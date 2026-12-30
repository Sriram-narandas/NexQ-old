"""Atomic advance appointment slot booking, capacity locking, listing, and cancellation."""

from __future__ import annotations

from datetime import date, datetime, time, timezone
from typing import Any
from uuid import UUID

from psycopg import AsyncConnection

from app.config import get_settings
from app.errors import AppError
from app.modules.appointments.schemas import BookAppointmentRequest
from app.security import sign_qr_token


async def get_queue_slots(
    conn: AsyncConnection,
    queue_id: UUID,
    slot_date: date,
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT queue_id, morning_slot_capacity, afternoon_slot_capacity
            FROM queues
            WHERE queue_id = %s;
            """,
            (queue_id,),
        )
        q = await cur.fetchone()
        if q is None:
            raise AppError("NOT_FOUND", "Queue not found.", 404)

        await cur.execute(
            """
            SELECT slot_period::text AS slot_period, COUNT(*)::int AS booked
            FROM appointments
            WHERE queue_id = %s AND slot_date = %s AND status != 'CANCELLED'
            GROUP BY slot_period;
            """,
            (queue_id, slot_date),
        )
        counts = {r["slot_period"]: int(r["booked"]) for r in await cur.fetchall()}

    morning_cap = int(q["morning_slot_capacity"])
    afternoon_cap = int(q["afternoon_slot_capacity"])
    morning_booked = counts.get("MORNING", 0)
    afternoon_booked = counts.get("AFTERNOON", 0)
    return {
        "queue_id": str(queue_id),
        "slot_date": slot_date.isoformat(),
        "slots": {
            "MORNING": {
                "capacity": morning_cap,
                "booked": morning_booked,
                "remaining": max(morning_cap - morning_booked, 0),
            },
            "AFTERNOON": {
                "capacity": afternoon_cap,
                "booked": afternoon_booked,
                "remaining": max(afternoon_cap - afternoon_booked, 0),
            },
        },
    }


async def book_appointment(
    conn: AsyncConnection,
    customer_id: UUID,
    req: BookAppointmentRequest,
) -> dict[str, Any]:
    settings = get_settings()
    if req.slot_date < datetime.now(timezone.utc).date():
        raise AppError("VALIDATION_ERROR", "Cannot book an appointment in the past.", 422)

    slot_clock = time(9, 30) if req.slot_period == "MORNING" else time(14, 30)
    slot_time = datetime.combine(req.slot_date, slot_clock, tzinfo=timezone.utc)
    expires_at = datetime.combine(req.slot_date, time(23, 59), tzinfo=timezone.utc)

    async with conn.cursor() as cur:
        # Row-level lock on queue prevents concurrent overbooking
        await cur.execute(
            """
            SELECT q.queue_id, q.business_id, q.service_type,
                   q.morning_slot_capacity, q.afternoon_slot_capacity,
                   b.name AS business_name
            FROM queues q
            JOIN businesses b ON b.business_id = q.business_id
            WHERE q.queue_id = %s
            FOR UPDATE OF q;
            """,
            (req.queue_id,),
        )
        q = await cur.fetchone()
        if q is None:
            raise AppError("NOT_FOUND", "Queue not found.", 404)

        capacity = (
            int(q["morning_slot_capacity"])
            if req.slot_period == "MORNING"
            else int(q["afternoon_slot_capacity"])
        )
        await cur.execute(
            """
            SELECT COUNT(*)::int AS booked
            FROM appointments
            WHERE queue_id = %s AND slot_date = %s
              AND slot_period = %s::slot_period AND status != 'CANCELLED';
            """,
            (req.queue_id, req.slot_date, req.slot_period),
        )
        booked = int((await cur.fetchone())["booked"])
        if booked >= capacity:
            raise AppError(
                "SLOT_FULL",
                f"The {req.slot_period} slot on {req.slot_date.isoformat()} is full.",
                409,
            )

        await cur.execute(
            """
            INSERT INTO appointments (
                customer_id, business_id, queue_id, slot_date,
                slot_period, slot_time, is_priority_pass, status
            )
            VALUES (%s, %s, %s, %s, %s::slot_period, %s, %s, 'BOOKED')
            RETURNING appointment_id, customer_id, business_id, queue_id,
                      slot_date, slot_period::text AS slot_period, slot_time,
                      is_priority_pass, status::text AS status, created_at;
            """,
            (
                customer_id,
                q["business_id"],
                req.queue_id,
                req.slot_date,
                req.slot_period,
                slot_time,
                req.is_priority_pass,
            ),
        )
        appt = await cur.fetchone()

        subject_id = f"APPT-{appt['appointment_id']}"
        qr_token, nonce = sign_qr_token(subject_id, req.queue_id, expires_at, settings.SECRET_KEY)
        await cur.execute(
            """
            INSERT INTO qr_checkin_passes (
                qr_token, appointment_id, queue_id, customer_id, nonce, expires_at, is_used
            )
            VALUES (%s, %s, %s, %s, %s, %s, FALSE)
            RETURNING pass_id, qr_token, expires_at, is_used;
            """,
            (qr_token, appt["appointment_id"], req.queue_id, customer_id, nonce, expires_at),
        )
        qr_row = await cur.fetchone()

    await conn.commit()
    return {
        "appointment": {
            "appointment_id": str(appt["appointment_id"]),
            "customer_id": str(appt["customer_id"]),
            "business_id": str(appt["business_id"]),
            "business_name": q["business_name"],
            "queue_id": str(appt["queue_id"]),
            "service_type": q["service_type"],
            "slot_date": appt["slot_date"].isoformat(),
            "slot_period": appt["slot_period"],
            "slot_time": appt["slot_time"].isoformat(),
            "is_priority_pass": bool(appt["is_priority_pass"]),
            "status": appt["status"],
            "created_at": appt["created_at"].isoformat(),
        },
        "qr_pass": {
            "pass_id": str(qr_row["pass_id"]),
            "qr_token": qr_row["qr_token"],
            "expires_at": qr_row["expires_at"].isoformat(),
            "is_used": bool(qr_row["is_used"]),
        },
    }


async def list_my_appointments(conn: AsyncConnection, customer_id: UUID) -> list[dict[str, Any]]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT a.appointment_id, a.customer_id, a.business_id, a.queue_id,
                   a.slot_date, a.slot_period::text AS slot_period, a.slot_time,
                   a.is_priority_pass, a.status::text AS status, a.created_at,
                   b.name AS business_name, q.service_type,
                   qr.pass_id, qr.qr_token, qr.expires_at AS qr_expires_at, qr.is_used AS qr_is_used
            FROM appointments a
            JOIN businesses b ON b.business_id = a.business_id
            JOIN queues q ON q.queue_id = a.queue_id
            LEFT JOIN qr_checkin_passes qr ON qr.appointment_id = a.appointment_id
            WHERE a.customer_id = %s
            ORDER BY a.slot_date DESC, a.created_at DESC
            LIMIT 25;
            """,
            (customer_id,),
        )
        rows = await cur.fetchall()

    return [
        {
            "appointment_id": str(r["appointment_id"]),
            "business_id": str(r["business_id"]),
            "business_name": r["business_name"],
            "queue_id": str(r["queue_id"]),
            "service_type": r["service_type"],
            "slot_date": r["slot_date"].isoformat(),
            "slot_period": r["slot_period"],
            "slot_time": r["slot_time"].isoformat(),
            "is_priority_pass": bool(r["is_priority_pass"]),
            "status": r["status"],
            "qr_pass": (
                {
                    "pass_id": str(r["pass_id"]),
                    "qr_token": r["qr_token"],
                    "expires_at": r["qr_expires_at"].isoformat(),
                    "is_used": bool(r["qr_is_used"]),
                }
                if r["qr_token"]
                else None
            ),
        }
        for r in rows
    ]


async def cancel_appointment(
    conn: AsyncConnection,
    customer_id: UUID,
    appointment_id: UUID,
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            """
            SELECT appointment_id, customer_id, status::text AS status
            FROM appointments
            WHERE appointment_id = %s
            FOR UPDATE;
            """,
            (appointment_id,),
        )
        row = await cur.fetchone()
        if row is None:
            raise AppError("NOT_FOUND", "Appointment not found.", 404)
        if row["customer_id"] != customer_id:
            raise AppError("FORBIDDEN", "You do not own this appointment.", 403)
        if row["status"] != "BOOKED":
            raise AppError(
                "APPOINTMENT_NOT_BOOKED",
                f"Cannot cancel appointment with status {row['status']}.",
                409,
            )

        await cur.execute(
            """
            UPDATE appointments
            SET status = 'CANCELLED'
            WHERE appointment_id = %s
            RETURNING appointment_id, status::text AS status;
            """,
            (appointment_id,),
        )
        updated = await cur.fetchone()
    await conn.commit()
    return {
        "appointment": {
            "appointment_id": str(updated["appointment_id"]),
            "status": updated["status"],
        }
    }
