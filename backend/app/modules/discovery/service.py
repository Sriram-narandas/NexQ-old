"""PostGIS geospatial business discovery and live crowd enrichment."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from app.cache import invalidate_sector_caches, ttl_cache
from app.errors import AppError
from app.ml_predictor import classify_crowd_pin, predict_wait_with_source

_SECTORS_TTL_SECONDS = 60.0
_DISCOVER_TTL_SECONDS = 5.0
_DETAIL_TTL_SECONDS = 5.0
_TV_BOARD_TTL_SECONDS = 2.0


def normalize_sector_code(name: str) -> str:
    code = re.sub(r"[^A-Z0-9]+", "_", name.strip().upper()).strip("_")[:64]
    if not code:
        raise AppError("VALIDATION_ERROR", "Sector name must contain alphanumeric characters.", 422)
    return code


def _enrich_queue_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    enriched: list[dict[str, Any]] = []
    for row in rows:
        waiting = int(row.get("waiting_count") or 0)
        active_cnt = int(row.get("active_counters") or 0)
        est_wait, ml_mode, source = predict_wait_with_source(
            queue_id=row["queue_id"],
            people_ahead=waiting,
            active_counters=active_cnt,
            service_type_code=int(row["service_type_code"]),
            default_service_mins=float(row["default_service_mins"]),
            rolling_avg_service_mins=float(row["rolling_avg_service_mins"]),
            completed_logs_count=int(row.get("completed_logs_count") or 0),
        )
        pin = classify_crowd_pin(waiting, est_wait)
        enriched.append(
            {
                "queue_id": str(row["queue_id"]),
                "queue_number": int(row["queue_number"]),
                "service_type": row["service_type"],
                "service_type_code": int(row["service_type_code"]),
                "is_gatekeeper_paused": bool(row["is_gatekeeper_paused"]),
                "waiting_count": waiting,
                "active_counters": active_cnt,
                "default_service_mins": float(row["default_service_mins"]),
                "rolling_avg_service_mins": round(float(row["rolling_avg_service_mins"]), 2),
                "est_wait_mins": est_wait,
                "crowd_pin": pin,
                "ml_mode": ml_mode,
                "prediction_source": source,
                "ml_algorithm": row.get("ml_algorithm") or "ColdStart",
                "ml_mae": row.get("ml_mae"),
                "ml_rmse": row.get("ml_rmse"),
                "morning_slot_capacity": int(row["morning_slot_capacity"]),
                "afternoon_slot_capacity": int(row["afternoon_slot_capacity"]),
            }
        )
    return enriched


async def list_sectors(conn: AsyncConnection) -> dict[str, Any]:
    cache_key = "sectors:all"
    cached = ttl_cache.get(cache_key)
    if cached is not None:
        return cached

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT s.sector_code, s.display_name, s.default_service_mins, s.is_custom,
                   COUNT(b.business_id)::int AS venue_count
            FROM sectors s
            LEFT JOIN businesses b ON b.category = s.sector_code
            GROUP BY s.sector_code, s.display_name, s.default_service_mins, s.is_custom
            ORDER BY venue_count DESC, s.display_name ASC;
            """
        )
        rows = await cur.fetchall()

    payload = {
        "count": len(rows),
        "sectors": [
            {
                "sector_code": r["sector_code"],
                "display_name": r["display_name"],
                "default_service_mins": float(r["default_service_mins"]),
                "is_custom": bool(r["is_custom"]),
                "venue_count": int(r["venue_count"]),
            }
            for r in rows
        ],
    }
    ttl_cache.set(cache_key, payload, _SECTORS_TTL_SECONDS)
    return payload


async def create_sector(
    conn: AsyncConnection,
    display_name: str,
    default_service_mins: float = 6.0,
) -> dict[str, Any]:
    clean_name = display_name.strip()
    if len(clean_name) < 2:
        raise AppError("VALIDATION_ERROR", "Sector display name must be at least 2 characters.", 422)
    code = normalize_sector_code(clean_name)
    async with conn.cursor() as cur:
        await cur.execute("SELECT sector_code FROM sectors WHERE sector_code = %s;", (code,))
        if await cur.fetchone() is not None:
            raise AppError("SECTOR_EXISTS", f"Sector '{code}' already exists.", 409)
        await cur.execute(
            """
            INSERT INTO sectors (sector_code, display_name, default_service_mins, is_custom)
            VALUES (%s, %s, %s, TRUE)
            RETURNING sector_code, display_name, default_service_mins, is_custom;
            """,
            (code, clean_name, default_service_mins),
        )
        row = await cur.fetchone()
    await conn.commit()
    invalidate_sector_caches()
    return {
        "sector": {
            "sector_code": row["sector_code"],
            "display_name": row["display_name"],
            "default_service_mins": float(row["default_service_mins"]),
            "is_custom": bool(row["is_custom"]),
            "venue_count": 0,
        }
    }


async def discover_businesses(
    conn: AsyncConnection,
    lat: float,
    lng: float,
    radius_km: float = 15.0,
    category: str | None = None,
    open_only: bool = False,
) -> dict[str, Any]:
    norm_cat = normalize_sector_code(category) if category else ""
    cache_key = f"discover:{round(lat, 2)}:{round(lng, 2)}:{round(radius_km, 1)}:{norm_cat}:{int(open_only)}"
    cached = ttl_cache.get(cache_key)
    if cached is not None:
        return cached

    radius_meters = max(radius_km, 0.1) * 1000.0
    clauses = [
        "ST_DWithin(b.location, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, %s)",
        "b.approval_status = 'APPROVED'",
    ]
    params: list[Any] = [lng, lat, radius_meters]

    if norm_cat:
        clauses.append("b.category = %s")
        params.append(norm_cat)
    if open_only:
        clauses.append("b.is_open = TRUE")

    where_sql = " AND ".join(clauses)
    sql = f"""
        WITH matched AS (
            SELECT
                b.business_id,
                b.name,
                b.category::text AS category,
                b.address,
                ST_Y(b.location::geometry) AS lat,
                ST_X(b.location::geometry) AS lng,
                ROUND(
                    ST_Distance(
                        b.location,
                        ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
                    )::numeric,
                    1
                )::float AS distance_meters,
                b.is_open,
                b.operating_hours,
                b.reputation_score,
                b.total_ratings
            FROM businesses b
            WHERE {where_sql}
        ),
        queue_stats AS (
            SELECT
                q.business_id,
                json_agg(
                    json_build_object(
                        'queue_id', q.queue_id::text,
                        'queue_number', q.queue_number,
                        'service_type', q.service_type,
                        'service_type_code', q.service_type_code,
                        'default_service_mins', q.default_service_mins,
                        'rolling_avg_service_mins', q.rolling_avg_service_mins,
                        'is_gatekeeper_paused', q.is_gatekeeper_paused,
                        'morning_slot_capacity', q.morning_slot_capacity,
                        'afternoon_slot_capacity', q.afternoon_slot_capacity,
                        'waiting_count', COALESCE(wt.waiting_cnt, 0)::int,
                        'active_counters', COALESCE(ac.active_cnt, 0)::int,
                        'completed_logs_count', COALESCE(sl.log_cnt, 0)::int,
                        'ml_algorithm', m.algorithm,
                        'ml_mae', m.mae,
                        'ml_rmse', m.rmse
                    )
                    ORDER BY q.queue_number ASC
                ) AS queues_json
            FROM queues q
            JOIN matched mb ON mb.business_id = q.business_id
            LEFT JOIN (
                SELECT queue_id, COUNT(*) AS waiting_cnt
                FROM queue_tickets
                WHERE status = 'WAITING'
                GROUP BY queue_id
            ) wt ON wt.queue_id = q.queue_id
            LEFT JOIN (
                SELECT queue_id, COUNT(*) AS active_cnt
                FROM counters
                WHERE status = 'ACTIVE'
                GROUP BY queue_id
            ) ac ON ac.queue_id = q.queue_id
            LEFT JOIN (
                SELECT queue_id, COUNT(*) AS log_cnt
                FROM service_logs_and_feedback
                GROUP BY queue_id
            ) sl ON sl.queue_id = q.queue_id
            LEFT JOIN per_queue_regression_models m ON m.queue_id = q.queue_id
            GROUP BY q.business_id
        )
        SELECT
            m.*,
            COALESCE(qs.queues_json, '[]'::json) AS queues_json
        FROM matched m
        LEFT JOIN queue_stats qs ON qs.business_id = m.business_id
        ORDER BY m.distance_meters ASC;
    """
    query_params = [lng, lat, *params]

    async with conn.cursor() as cur:
        await cur.execute(sql, query_params)
        businesses = await cur.fetchall()

    enriched: list[dict[str, Any]] = []
    for b in businesses:
        queues = _enrich_queue_rows(b["queues_json"] or [])
        primary = queues[0] if queues else None
        total_waiting = sum(q["waiting_count"] for q in queues)
        primary_wait = primary["est_wait_mins"] if primary else 0.0
        primary_pin = primary["crowd_pin"] if primary else "GREEN"

        enriched.append(
            {
                "business_id": str(b["business_id"]),
                "name": b["name"],
                "category": b["category"],
                "address": b["address"],
                "lat": float(b["lat"]),
                "lng": float(b["lng"]),
                "distance_meters": float(b["distance_meters"]),
                "distance_km": round(float(b["distance_meters"]) / 1000.0, 2),
                "is_open": bool(b["is_open"]),
                "operating_hours": b["operating_hours"],
                "reputation_score": float(b["reputation_score"]),
                "total_ratings": int(b["total_ratings"]),
                "waiting_count": total_waiting,
                "est_wait_mins": primary_wait,
                "crowd_pin": primary_pin,
                "queues": queues,
            }
        )

    payload = {
        "center": {"lat": lat, "lng": lng, "radius_km": radius_km},
        "count": len(enriched),
        "businesses": enriched,
    }
    ttl_cache.set(cache_key, payload, _DISCOVER_TTL_SECONDS)
    return payload


async def get_business_detail(conn: AsyncConnection, business_id: UUID) -> dict[str, Any]:
    cache_key = f"biz_detail:{business_id}"
    cached = ttl_cache.get(cache_key)
    if cached is not None:
        return cached

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                b.business_id,
                b.name,
                b.category::text AS category,
                b.address,
                ST_Y(b.location::geometry) AS lat,
                ST_X(b.location::geometry) AS lng,
                b.is_open,
                b.operating_hours,
                b.reputation_score,
                b.total_ratings,
                COALESCE((
                    SELECT json_agg(
                        json_build_object(
                            'queue_id', q.queue_id::text,
                            'queue_number', q.queue_number,
                            'service_type', q.service_type,
                            'service_type_code', q.service_type_code,
                            'default_service_mins', q.default_service_mins,
                            'rolling_avg_service_mins', q.rolling_avg_service_mins,
                            'is_gatekeeper_paused', q.is_gatekeeper_paused,
                            'morning_slot_capacity', q.morning_slot_capacity,
                            'afternoon_slot_capacity', q.afternoon_slot_capacity,
                            'waiting_count', COALESCE((SELECT COUNT(*) FROM queue_tickets qt WHERE qt.queue_id = q.queue_id AND qt.status = 'WAITING'), 0)::int,
                            'active_counters', COALESCE((SELECT COUNT(*) FROM counters c2 WHERE c2.queue_id = q.queue_id AND c2.status = 'ACTIVE'), 0)::int,
                            'completed_logs_count', COALESCE((SELECT COUNT(*) FROM service_logs_and_feedback sl2 WHERE sl2.queue_id = q.queue_id), 0)::int,
                            'ml_algorithm', m.algorithm,
                            'ml_mae', m.mae,
                            'ml_rmse', m.rmse
                        )
                        ORDER BY q.queue_number ASC
                    )
                    FROM queues q
                    LEFT JOIN per_queue_regression_models m ON m.queue_id = q.queue_id
                    WHERE q.business_id = b.business_id
                ), '[]'::json) AS queues_json,
                COALESCE((
                    SELECT json_agg(
                        json_build_object(
                            'counter_id', c.counter_id,
                            'queue_id', c.queue_id::text,
                            'counter_number', c.counter_number,
                            'label', c.label,
                            'status', c.status::text,
                            'current_ticket_id', c.current_ticket_id
                        )
                        ORDER BY c.counter_number ASC
                    )
                    FROM counters c
                    WHERE c.business_id = b.business_id
                ), '[]'::json) AS counters_json,
                COALESCE((
                    SELECT json_agg(rv)
                    FROM (
                        SELECT
                            sl.log_id::text AS log_id,
                            sl.star_rating,
                            sl.comment,
                            u.name AS customer_name,
                            sl.created_at
                        FROM service_logs_and_feedback sl
                        JOIN customer_profiles cp ON cp.customer_id = sl.customer_id
                        JOIN users u ON u.user_id = cp.user_id
                        WHERE sl.business_id = b.business_id AND sl.star_rating IS NOT NULL
                        ORDER BY sl.created_at DESC
                        LIMIT 10
                    ) rv
                ), '[]'::json) AS reviews_json
            FROM businesses b
            WHERE b.business_id = %s;
            """,
            (business_id,),
        )
        biz = await cur.fetchone()

    if biz is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)

    queues = _enrich_queue_rows(biz["queues_json"] or [])
    reviews = biz["reviews_json"] or []

    payload = {
        "business": {
            "business_id": str(biz["business_id"]),
            "name": biz["name"],
            "category": biz["category"],
            "address": biz["address"],
            "lat": float(biz["lat"]),
            "lng": float(biz["lng"]),
            "is_open": bool(biz["is_open"]),
            "operating_hours": biz["operating_hours"],
            "reputation_score": float(biz["reputation_score"]),
            "total_ratings": int(biz["total_ratings"]),
        },
        "queues": queues,
        "counters": biz["counters_json"] or [],
        "recent_reviews": [
            {
                "log_id": r["log_id"],
                "star_rating": int(r["star_rating"]),
                "comment": r["comment"],
                "customer_name": r["customer_name"],
                "created_at": r["created_at"],
            }
            for r in reviews
        ],
    }
    ttl_cache.set(cache_key, payload, _DETAIL_TTL_SECONDS)
    return payload


async def get_business_tv_board(
    conn: AsyncConnection,
    business_id: UUID,
) -> dict[str, Any]:
    """Read-only, zero-PII lobby TV display snapshot for /tv/:storeId (single round-trip)."""
    cache_key = f"tv_board:{business_id}"
    cached = ttl_cache.get(cache_key)
    if cached is not None:
        return cached

    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT
                b.business_id,
                b.name,
                b.category::text AS category,
                b.address,
                b.is_open,
                b.operating_hours,
                COALESCE((
                    SELECT json_agg(
                        json_build_object(
                            'ticket_id', qt.ticket_id,
                            'queue_id', qt.queue_id::text,
                            'queue_number', q.queue_number,
                            'service_type', q.service_type,
                            'counter_id', qt.counter_id,
                            'counter_label', COALESCE(c.label, 'Counter ' || COALESCE(qt.counter_id, 1)::text),
                            'is_priority_pass', qt.is_priority_pass,
                            'called_at', qt.called_at
                        )
                        ORDER BY qt.called_at DESC NULLS LAST
                    )
                    FROM queue_tickets qt
                    JOIN queues q ON q.queue_id = qt.queue_id
                    LEFT JOIN counters c ON c.counter_id = qt.counter_id
                    WHERE q.business_id = b.business_id AND qt.status = 'CALLED'
                ), '[]'::json) AS now_serving_json,
                COALESCE((
                    SELECT json_agg(nw)
                    FROM (
                        SELECT
                            qt.ticket_id,
                            qt.queue_id::text AS queue_id,
                            q.queue_number,
                            q.service_type,
                            qt.position_in_line,
                            qt.est_wait_mins,
                            qt.is_priority_pass
                        FROM queue_tickets qt
                        JOIN queues q ON q.queue_id = qt.queue_id
                        WHERE q.business_id = b.business_id AND qt.status = 'WAITING'
                        ORDER BY qt.is_priority_pass DESC, qt.joined_at ASC, qt.seq_number ASC
                        LIMIT 6
                    ) nw
                ), '[]'::json) AS next_in_line_json,
                COALESCE((
                    SELECT json_agg(
                        json_build_object(
                            'queue_id', q.queue_id::text,
                            'queue_number', q.queue_number,
                            'service_type', q.service_type,
                            'service_type_code', q.service_type_code,
                            'default_service_mins', q.default_service_mins,
                            'rolling_avg_service_mins', q.rolling_avg_service_mins,
                            'is_gatekeeper_paused', q.is_gatekeeper_paused,
                            'morning_slot_capacity', q.morning_slot_capacity,
                            'afternoon_slot_capacity', q.afternoon_slot_capacity,
                            'waiting_count', COALESCE((SELECT COUNT(*) FROM queue_tickets qt WHERE qt.queue_id = q.queue_id AND qt.status = 'WAITING'), 0)::int,
                            'active_counters', COALESCE((SELECT COUNT(*) FROM counters c2 WHERE c2.queue_id = q.queue_id AND c2.status = 'ACTIVE'), 0)::int,
                            'completed_logs_count', COALESCE((SELECT COUNT(*) FROM service_logs_and_feedback sl2 WHERE sl2.queue_id = q.queue_id), 0)::int,
                            'ml_algorithm', m.algorithm,
                            'ml_mae', m.mae,
                            'ml_rmse', m.rmse
                        )
                        ORDER BY q.queue_number ASC
                    )
                    FROM queues q
                    LEFT JOIN per_queue_regression_models m ON m.queue_id = q.queue_id
                    WHERE q.business_id = b.business_id
                ), '[]'::json) AS queues_json
            FROM businesses b
            WHERE b.business_id = %s;
            """,
            (business_id,),
        )
        biz = await cur.fetchone()

    if biz is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)

    queues = _enrich_queue_rows(biz["queues_json"] or [])

    payload = {
        "business": {
            "business_id": str(biz["business_id"]),
            "name": biz["name"],
            "category": biz["category"],
            "address": biz["address"],
            "is_open": bool(biz["is_open"]),
            "operating_hours": biz["operating_hours"],
        },
        "now_serving": biz["now_serving_json"] or [],
        "next_in_line": biz["next_in_line_json"] or [],
        "queues": [
            {
                "queue_id": q["queue_id"],
                "queue_number": q["queue_number"],
                "service_type": q["service_type"],
                "waiting_count": q["waiting_count"],
                "active_counters": q["active_counters"],
                "est_wait_mins": q["est_wait_mins"],
                "crowd_pin": q["crowd_pin"],
                "is_gatekeeper_paused": q["is_gatekeeper_paused"],
            }
            for q in queues
        ],
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    ttl_cache.set(cache_key, payload, _TV_BOARD_TTL_SECONDS)
    return payload
