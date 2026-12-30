"""Authentication, JWT expiry, invalid token & RBAC guard tests (CUSTOMER / STAFF / OWNER / ADMIN)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.config import get_settings
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_invalid_and_expired_jwt_rejected(api_client):
    settings = get_settings()

    # Missing header -> 401
    assert (await api_client.get("/api/v1/auth/me")).status_code == 401

    # Malformed token -> 401
    bad = await api_client.get(
        "/api/v1/auth/me", headers={"Authorization": "Bearer not-a-valid-jwt"}
    )
    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "UNAUTHORIZED"

    # Expired token -> 401
    expired = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000001",
            "role": "CUSTOMER",
            "email": "customer@nexq.app",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        settings.SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    exp_resp = await api_client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}
    )
    assert exp_resp.status_code == 401
    assert exp_resp.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.asyncio
async def test_rbac_guards_across_roles_and_admin(api_client):
    cust = await login_as(api_client, "customer@nexq.app")
    staff = await login_as(api_client, "staff@nexq.app")
    owner = await login_as(api_client, "owner@nexq.app")

    # CUSTOMER cannot access staff, owner, or admin
    assert (await api_client.get("/api/v1/staff/workspace", headers=cust["headers"])).status_code == 403
    assert (await api_client.get("/api/v1/owner/dashboard", headers=cust["headers"])).status_code == 403
    assert (await api_client.get("/api/v1/admin/businesses", headers=cust["headers"])).status_code == 403

    # STAFF can access staff workspace, cannot access owner or admin
    assert (await api_client.get("/api/v1/staff/workspace", headers=staff["headers"])).status_code == 200
    assert (await api_client.get("/api/v1/owner/dashboard", headers=staff["headers"])).status_code == 403
    assert (await api_client.get("/api/v1/admin/businesses", headers=staff["headers"])).status_code == 403

    # OWNER (owner@nexq.app is in default ADMIN_EMAILS) can access staff, owner, and admin
    assert (await api_client.get("/api/v1/staff/workspace", headers=owner["headers"])).status_code == 200
    assert (await api_client.get("/api/v1/owner/dashboard", headers=owner["headers"])).status_code == 200
    assert (await api_client.get("/api/v1/admin/businesses", headers=owner["headers"])).status_code == 200
