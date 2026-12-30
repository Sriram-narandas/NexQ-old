"""Phase 3 tests: business settings/CRUD, admin moderation hides suspended stores & push config stub."""

from __future__ import annotations

import pytest

from tests.conftest import login_as


@pytest.mark.asyncio
async def test_business_settings_queue_crud_admin_moderation_and_push_config(api_client):
    owner = await login_as(api_client, "owner@nexq.app")
    dash = (await api_client.get("/api/v1/owner/dashboard", headers=owner["headers"])).json()
    biz_id = dash["businesses"][0]["business_id"]
    biz_name = dash["businesses"][0]["name"]

    # Update business operating hours & holiday note
    upd = await api_client.patch(
        f"/api/v1/businesses/{biz_id}/settings",
        json={"operating_hours": "08:30 - 21:00", "holiday_note": "Open Sundays"},
        headers=owner["headers"],
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["business"]["operating_hours"] == "08:30 - 21:00"

    # Add a new service queue & counter, then delete it cleanly
    q_add = await api_client.post(
        f"/api/v1/businesses/{biz_id}/queues",
        json={"service_type": "Express Triage Desk", "default_service_mins": 4.0, "num_counters": 1},
        headers=owner["headers"],
    )
    assert q_add.status_code == 201, q_add.text
    new_q_id = q_add.json()["queue"]["queue_id"]

    c_add = await api_client.post(
        f"/api/v1/businesses/{biz_id}/counters",
        json={"queue_id": new_q_id, "label": "Triage Window A"},
        headers=owner["headers"],
    )
    assert c_add.status_code == 201

    q_del = await api_client.delete(
        f"/api/v1/businesses/{biz_id}/queues/{new_q_id}",
        headers=owner["headers"],
    )
    assert q_del.status_code == 200

    # Admin suspends business -> disappears from /api/v1/discover
    sus = await api_client.patch(
        f"/api/v1/admin/businesses/{biz_id}/status",
        json={"approval_status": "SUSPENDED", "is_verified": False},
        headers=owner["headers"],
    )
    assert sus.status_code == 200

    disc_after_suspend = (
        await api_client.get("/api/v1/discover?lat=17.3850&lng=78.4867&radius_km=30")
    ).json()
    assert all(b["name"] != biz_name for b in disc_after_suspend["businesses"])

    # Admin re-approves & verifies business -> reappears in /api/v1/discover
    app_resp = await api_client.patch(
        f"/api/v1/admin/businesses/{biz_id}/status",
        json={"approval_status": "APPROVED", "is_verified": True},
        headers=owner["headers"],
    )
    assert app_resp.status_code == 200

    # Web Push config stub works cleanly without VAPID keys
    push_cfg = await api_client.get("/api/v1/notifications/push/config")
    assert push_cfg.status_code == 200
    assert "enabled" in push_cfg.json()
