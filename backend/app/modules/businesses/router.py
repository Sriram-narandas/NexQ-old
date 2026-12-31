"""REST routes for business settings, service/counter CRUD & platform admin moderation."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends
from psycopg import AsyncConnection

from app.cache import invalidate_live_queue_caches, invalidate_sector_caches
from app.db import get_db
from app.modules.businesses import service
from app.modules.businesses.schemas import (
    AdminBusinessStatusRequest,
    CreateCounterRequest,
    CreateQueueServiceRequest,
    UpdateBusinessSettingsRequest,
)
from app.security import require_admin, require_role

router = APIRouter(prefix="/api/v1", tags=["Businesses & Admin"])


@router.patch("/businesses/{business_id}/settings")
async def update_business_settings(
    business_id: UUID,
    req: UpdateBusinessSettingsRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.update_business_settings(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.post("/businesses/{business_id}/queues", status_code=201)
async def create_business_queue(
    business_id: UUID,
    req: CreateQueueServiceRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.add_queue_service(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.delete("/businesses/{business_id}/queues/{queue_id}")
async def delete_business_queue(
    business_id: UUID,
    queue_id: UUID,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.delete_queue_service(conn, business_id, queue_id, user)
    invalidate_live_queue_caches()
    return res


@router.post("/businesses/{business_id}/counters", status_code=201)
async def create_business_counter(
    business_id: UUID,
    req: CreateCounterRequest,
    user: dict[str, Any] = Depends(require_role("OWNER", "ADMIN")),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.add_counter(conn, business_id, user, req)
    invalidate_live_queue_caches()
    return res


@router.get("/admin/businesses")
async def list_all_businesses_admin(
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    return await service.admin_list_businesses(conn)


@router.patch("/admin/businesses/{business_id}/status")
async def moderate_business_admin(
    business_id: UUID,
    req: AdminBusinessStatusRequest,
    _: dict[str, Any] = Depends(require_admin),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    res = await service.admin_update_business_status(conn, business_id, req)
    invalidate_sector_caches()
    invalidate_live_queue_caches()
    return res
