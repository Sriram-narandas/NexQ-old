"""Web Push subscription endpoints (persists subscriptions; stub-safe without VAPID keys)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from psycopg import AsyncConnection
from pydantic import BaseModel, Field

from app.config import get_settings
from app.db import get_db
from app.security import get_optional_user

router = APIRouter(prefix="/api/v1/notifications/push", tags=["Web Push"])


class PushKeys(BaseModel):
    p256dh: str = Field(..., min_length=10, max_length=512)
    auth: str = Field(..., min_length=6, max_length=256)


class PushSubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=1024)
    keys: PushKeys
    user_agent: str | None = Field(default=None, max_length=300)


class PushUnsubscribeRequest(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=1024)


@router.get("/config")
async def push_config() -> dict[str, Any]:
    settings = get_settings()
    return {
        "enabled": settings.web_push_configured,
        "vapid_public_key": settings.VAPID_PUBLIC_KEY.strip() or None,
        "mode": "active" if settings.web_push_configured else "stub_no_vapid_keys",
        "note": (
            "Web Push is active."
            if settings.web_push_configured
            else "Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY env vars to dispatch background push notifications. Subscriptions are persisted and Web Audio chimes remain active in-tab."
        ),
    }


@router.post("/subscribe", status_code=201)
async def subscribe_push(
    req: PushSubscribeRequest,
    user: dict[str, Any] | None = Depends(get_optional_user),
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    user_id = user["user_id"] if user else None
    async with conn.cursor() as cur:
        await cur.execute(
            """
            INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (endpoint) DO UPDATE
            SET user_id = COALESCE(EXCLUDED.user_id, push_subscriptions.user_id),
                p256dh = EXCLUDED.p256dh,
                auth = EXCLUDED.auth,
                user_agent = EXCLUDED.user_agent
            RETURNING subscription_id;
            """,
            (user_id, req.endpoint, req.keys.p256dh, req.keys.auth, req.user_agent),
        )
        row = await cur.fetchone()
    await conn.commit()
    return {
        "subscribed": True,
        "subscription_id": str(row["subscription_id"]),
        "vapid_configured": get_settings().web_push_configured,
    }


@router.delete("/unsubscribe")
async def unsubscribe_push(
    req: PushUnsubscribeRequest,
    conn: AsyncConnection = Depends(get_db),
) -> dict[str, Any]:
    async with conn.cursor() as cur:
        await cur.execute(
            "DELETE FROM push_subscriptions WHERE endpoint = %s;",
            (req.endpoint,),
        )
    await conn.commit()
    return {"unsubscribed": True}
