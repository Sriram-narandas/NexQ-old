"""Business management, dynamic crowd thresholds, service/counter CRUD & admin moderation."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from app.errors import AppError
from app.modules.businesses.schemas import (
    AdminBusinessStatusRequest,
    CreateCounterRequest,
    CreateQueueServiceRequest,
    UpdateBusinessSettingsRequest,
)


async def _assert_business_owner(
    conn: AsyncConnection, business_id: UUID, user: dict[str, Any]
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT business_id, owner_id, name FROM businesses WHERE business_id = %s;",
            (business_id,),
        )
        biz = await cur.fetchone()
    if biz is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)
    if user["role"] != "ADMIN" and biz["owner_id"] != user["user_id"]:
        raise AppError("FORBIDDEN", "You do not own this business.", 403)
    return dict(biz)


async def update_business_settings(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: UpdateBusinessSettingsRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    updates: list[str] = []
    params: list[Any] = []

    field_map = {
        "is_open": req.is_open,
        "operating_hours": req.operating_hours.strip() if req.operating_hours is not None else None,
        "holiday_note": req.holiday_note.strip() if req.holiday_note is not None else None,
        "green_max_waiting": req.green_max_waiting,
        "green_max_wait_mins": req.green_max_wait_mins,
        "amber_max_waiting": req.amber_max_waiting,
        "amber_max_wait_mins": req.amber_max_wait_mins,
    }
    for col, val in field_map.items():
        if val is not None:
            updates.append(f"{col} = %s")
            params.append(val)

    if not updates:
        raise AppError("VALIDATION_ERROR", "No business settings fields provided.", 422)

    params.append(business_id)
    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            UPDATE businesses
            SET {", ".join(updates)}
            WHERE business_id = %s
            RETURNING business_id, name, category::text AS category, is_open, operating_hours,
                      holiday_note, approval_status, is_verified,
                      green_max_waiting, green_max_wait_mins, amber_max_waiting, amber_max_wait_mins;
            """,
            params,
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "business": {
            "business_id": str(row["business_id"]),
            "name": row["name"],
            "category": row["category"],
            "is_open": bool(row["is_open"]),
            "operating_hours": row["operating_hours"],
            "holiday_note": row["holiday_note"],
            "approval_status": row["approval_status"],
            "is_verified": bool(row["is_verified"]),
            "green_max_waiting": int(row["green_max_waiting"]),
            "green_max_wait_mins": float(row["green_max_wait_mins"]),
            "amber_max_waiting": int(row["amber_max_waiting"]),
            "amber_max_wait_mins": float(row["amber_max_wait_mins"]),
        }
    }


async def add_queue_service(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateQueueServiceRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT COALESCE(MAX(queue_number), 0)::int AS max_q FROM queues;"
        )
        next_q_num = int((await cur.fetchone())["max_q"]) + 1

        await cur.execute(
            "SELECT COALESCE(MAX(service_type_code), 0)::int AS max_code FROM queues WHERE business_id = %s;",
            (business_id,),
        )
        next_code = int((await cur.fetchone())["max_code"]) + 1

        await cur.execute(
            """
            INSERT INTO queues (
                queue_number, business_id, service_type, service_type_code,
                default_service_mins, rolling_avg_service_mins,
                morning_slot_capacity, afternoon_slot_capacity
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            RETURNING queue_id, queue_number, service_type, default_service_mins,
                      morning_slot_capacity, afternoon_slot_capacity;
            """,
            (
                next_q_num,
                business_id,
                req.service_type.strip(),
                next_code,
                req.default_service_mins,
                req.default_service_mins,
                req.morning_slot_capacity,
                req.afternoon_slot_capacity,
            ),
        )
        q_row = await cur.fetchone()

        await cur.execute(
            "SELECT COALESCE(MAX(counter_number), 0)::int AS max_c FROM counters WHERE business_id = %s;",
            (business_id,),
        )
        base_c = int((await cur.fetchone())["max_c"])

        counters = []
        for idx in range(1, req.num_counters + 1):
            c_num = base_c + idx
            label = f"Counter {c_num}"
            await cur.execute(
                """
                INSERT INTO counters (business_id, queue_id, counter_number, label, status)
                VALUES (%s, %s, %s, %s, 'ACTIVE')
                RETURNING counter_id, counter_number, label, status::text AS status;
                """,
                (business_id, q_row["queue_id"], c_num, label),
            )
            c_row = await cur.fetchone()
            counters.append(dict(c_row))

    await conn.commit()
    return {
        "queue": {
            "queue_id": str(q_row["queue_id"]),
            "queue_number": int(q_row["queue_number"]),
            "service_type": q_row["service_type"],
            "default_service_mins": float(q_row["default_service_mins"]),
            "morning_slot_capacity": int(q_row["morning_slot_capacity"]),
            "afternoon_slot_capacity": int(q_row["afternoon_slot_capacity"]),
        },
        "counters": counters,
    }


async def delete_queue_service(
    conn: AsyncConnection,
    business_id: UUID,
    queue_id: UUID,
    user: dict[str, Any],
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT queue_id FROM queues WHERE queue_id = %s AND business_id = %s;",
            (queue_id, business_id),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Queue not found for this business.", 404)

        await cur.execute(
            """
            SELECT COUNT(*)::int AS active_cnt
            FROM queue_tickets
            WHERE queue_id = %s AND status IN ('WAITING', 'CALLED');
            """,
            (queue_id,),
        )
        if int((await cur.fetchone())["active_cnt"]) > 0:
            raise AppError(
                "COUNTER_BUSY",
                "Cannot delete a queue while tickets are still waiting or called.",
                409,
            )

        await cur.execute("DELETE FROM queues WHERE queue_id = %s;", (queue_id,))
    await conn.commit()
    return {"deleted": True, "queue_id": str(queue_id)}


async def add_counter(
    conn: AsyncConnection,
    business_id: UUID,
    user: dict[str, Any],
    req: CreateCounterRequest,
) -> dict[str, Any]:
    await _assert_business_owner(conn, business_id, user)
    async with conn.cursor() as cur:
        await cur.execute(
            "SELECT queue_id FROM queues WHERE queue_id = %s AND business_id = %s;",
            (req.queue_id, business_id),
        )
        if await cur.fetchone() is None:
            raise AppError("NOT_FOUND", "Queue not found for this business.", 404)

        await cur.execute(
            "SELECT COALESCE(MAX(counter_number), 0)::int AS max_c FROM counters WHERE business_id = %s;",
            (business_id,),
        )
        next_num = int((await cur.fetchone())["max_c"]) + 1
        label = (req.label or "").strip() or f"Counter {next_num}"

        await cur.execute(
            """
            INSERT INTO counters (business_id, queue_id, counter_number, label, status)
            VALUES (%s, %s, %s, %s, 'ACTIVE')
            RETURNING counter_id, queue_id, counter_number, label, status::text AS status;
            """,
            (business_id, req.queue_id, next_num, label),
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "counter": {
            "counter_id": int(row["counter_id"]),
            "queue_id": str(row["queue_id"]),
            "counter_number": int(row["counter_number"]),
            "label": row["label"],
            "status": row["status"],
        }
    }


async def admin_list_businesses(conn: AsyncConnection) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT b.business_id, b.name, b.category::text AS category, b.address,
                   b.is_open, b.operating_hours, b.approval_status, b.is_verified,
                   b.reputation_score, b.total_ratings, b.created_at,
                   u.name AS owner_name, u.email AS owner_email,
                   COUNT(DISTINCT q.queue_id)::int AS queue_count
            FROM businesses b
            JOIN users u ON u.user_id = b.owner_id
            LEFT JOIN queues q ON q.business_id = b.business_id
            GROUP BY b.business_id, u.name, u.email
            ORDER BY b.created_at DESC;
            """
        )
        rows = await cur.fetchall()
    return {
        "count": len(rows),
        "businesses": [
            {
                "business_id": str(r["business_id"]),
                "name": r["name"],
                "category": r["category"],
                "address": r["address"],
                "is_open": bool(r["is_open"]),
                "operating_hours": r["operating_hours"],
                "approval_status": r["approval_status"],
                "is_verified": bool(r["is_verified"]),
                "reputation_score": float(r["reputation_score"]),
                "total_ratings": int(r["total_ratings"]),
                "owner_name": r["owner_name"],
                "owner_email": r["owner_email"],
                "queue_count": int(r["queue_count"]),
                "created_at": r["created_at"].isoformat(),
            }
            for r in rows
        ],
    }


async def admin_update_business_status(
    conn: AsyncConnection,
    business_id: UUID,
    req: AdminBusinessStatusRequest,
) -> dict[str, Any]:
    is_verified_sql = ""
    params: list[Any] = [req.approval_status]
    if req.is_verified is not None:
        is_verified_sql = ", is_verified = %s"
        params.append(req.is_verified)
    params.append(business_id)

    async with conn.cursor() as cur:
        await cur.execute(
            f"""
            UPDATE businesses
            SET approval_status = %s {is_verified_sql}
            WHERE business_id = %s
            RETURNING business_id, name, category::text AS category, approval_status, is_verified;
            """,
            params,
        )
        row = await cur.fetchone()
    if row is None:
        raise AppError("NOT_FOUND", "Business not found.", 404)
    await conn.commit()
    return {
        "business": {
            "business_id": str(row["business_id"]),
            "name": row["name"],
            "category": row["category"],
            "approval_status": row["approval_status"],
            "is_verified": bool(row["is_verified"]),
        }
    }
