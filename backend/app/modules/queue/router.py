"""Virtual Queue & Appointment REST endpoints."""

from __future__ import annotations

import time
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from psycopg import AsyncConnection

from app.db import get_db
from app.errors import AppError
from app.modules.notifications.hub import notification_hub
from app.modules.queue import service
from app.modules.queue.schemas import (
    BookAppointmentRequest,
    GuestJoinQueueRequest,
    JoinQueueRequest,
)
from app.security import get_ticket_principal, require_role

router = APIRouter(prefix="/api/v1", tags=["Queue & Appointments"])

# Lightweight in-memory sliding-window rate limiter for public guest-join (10 req / 60s per IP)
_GUEST_JOIN_WINDOW_SECONDS = 60.0
_GUEST_JOIN_MAX_REQUESTS = 10
_guest_join_hits: dict[str, list[float]] = defaultdict(list)


def _check_guest_join_rate_limit(request: Request) -> None:
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    cutoff = now - _GUEST_JOIN_WINDOW_SECONDS
    recent = [ts for ts in _guest_join_hits.get(client_ip, []) if ts > cutoff]
    if len(recent) >= _GUEST_JOIN_MAX_REQUESTS:
        raise AppError(
            "RATE_LIMITED",
            "Too many walk-in join requests from this device. Please wait a minute and try again.",
            429,
        )
    recent.append(now)
    _guest_join_hits[client_ip] = recent


def reset_guest_join_rate_limiter() -> None:
    _guest_join_hits.clear()


@router.get("/queues/{queue_id}/public")
async def public_queue_info(
    queue_id: UUID,
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_public_queue_info(conn, queue_id)


@router.post("/queues/{queue_id}/join", status_code=201)
async def join_queue(
    queue_id: UUID,
    req: JoinQueueRequest = JoinQueueRequest(),
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    result, snapshot = await service.join_queue(
        conn, user["customer_id"], queue_id, req.is_priority_pass
    )
    await notification_hub.publish_queue_snapshot(queue_id, snapshot)
    return result


@router.post("/queues/{queue_id}/guest-join", status_code=201)
async def guest_join_queue(
    queue_id: UUID,
    req: GuestJoinQueueRequest,
    request: Request,
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    _check_guest_join_rate_limit(request)
    result, snapshot = await service.guest_join_queue(conn, queue_id, req)
    await notification_hub.publish_queue_snapshot(queue_id, snapshot)
    return result


@router.get("/tickets/my")
async def my_tickets(
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    tickets = await service.list_my_tickets(conn, user["customer_id"])
    return {"tickets": tickets}


@router.get("/tickets/{ticket_id}")
async def get_ticket(
    ticket_id: str,
    user: dict[str, Any] = Depends(get_ticket_principal),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_ticket_detail(conn, ticket_id, user)


@router.post("/tickets/{ticket_id}/leave")
async def leave_ticket(
    ticket_id: str,
    user: dict[str, Any] = Depends(get_ticket_principal),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    if user["role"] == "GUEST_TICKET":
        if user.get("ticket_id") != ticket_id:
            raise AppError(
                "FORBIDDEN",
                "This walk-in token can only cancel its own ticket.",
                403,
            )
    elif user["role"] != "CUSTOMER":
        raise AppError(
            "FORBIDDEN",
            f"Access requires role CUSTOMER, got {user['role']}.",
            403,
        )
    result, snapshot = await service.leave_ticket(conn, user["customer_id"], ticket_id)
    await notification_hub.publish_queue_snapshot(snapshot["queue_id"], snapshot)
    return result


@router.get("/queues/{queue_id}/slots")
async def queue_slots(
    queue_id: UUID,
    slot_date: date = Query(default_factory=lambda: datetime.now(timezone.utc).date()),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.get_queue_slots(conn, queue_id, slot_date)


@router.post("/appointments", status_code=201)
async def create_appointment(
    req: BookAppointmentRequest,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.book_appointment(conn, user["customer_id"], req)


@router.get("/appointments/my")
async def my_appointments(
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    appointments = await service.list_my_appointments(conn, user["customer_id"])
    return {"appointments": appointments}


@router.post("/appointments/{appointment_id}/cancel")
async def cancel_appointment(
    appointment_id: UUID,
    user: dict[str, Any] = Depends(require_role("CUSTOMER")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.cancel_appointment(conn, user["customer_id"], appointment_id)
