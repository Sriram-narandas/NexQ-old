"""Integration tests for Per-Queue Walk-In QR endpoint, Guest sessions, and Guest->Customer upgrades."""

from __future__ import annotations

import pytest

from tests.conftest import login_as


@pytest.mark.asyncio
async def test_public_queue_qr_info_and_guest_join_upgrade_flow(api_client):
    discover = (await api_client.get("/api/v1/discover?lat=17.3850&lng=78.4867&radius_km=15")).json()
    freshmart = next(b for b in discover["businesses"] if "FreshMart" in b["name"])
    q5_id = freshmart["queues"][0]["queue_id"]

    # 1. Public Queue QR info endpoint works without auth
    pub_res = await api_client.get(f"/api/v1/queues/{q5_id}/public")
    assert pub_res.status_code == 200, pub_res.text
    pub = pub_res.json()["queue"]
    assert pub["queue_id"] == q5_id
    assert pub["business_name"] == "FreshMart Express Superstore"
    assert pub["join_path"] == f"/?join_queue={q5_id}"

    # Unknown queue -> 404
    missing = await api_client.get("/api/v1/queues/00000000-0000-0000-0000-000000000099/public")
    assert missing.status_code == 404

    # 2. Create temporary Guest session (simulates mobile user tapping "Use Guest Account & Join")
    guest_res = await api_client.post(
        "/api/v1/auth/guest",
        json={"name": "Walk-In Guest", "language": "EN"},
    )
    assert guest_res.status_code == 201, guest_res.text
    guest_data = guest_res.json()
    assert guest_data["user"]["role"] == "CUSTOMER"
    assert guest_data["user"]["is_guest"] is True
    guest_headers = {"Authorization": f"Bearer {guest_data['access_token']}"}
    guest_email = guest_data["user"]["email"]

    # Guest accounts cannot log in via password login endpoint
    bad_login = await api_client.post(
        "/api/v1/auth/login",
        json={"email": guest_email, "password": "Password123!"},
    )
    assert bad_login.status_code == 401

    # 3. Guest joins the scanned queue -> gets formatted ticket + single-use check-in QR pass
    join_res = await api_client.post(
        f"/api/v1/queues/{q5_id}/join",
        json={"is_priority_pass": False},
        headers=guest_headers,
    )
    assert join_res.status_code == 201, join_res.text
    ticket_id = join_res.json()["ticket"]["ticket_id"]
    qr_token = join_res.json()["qr_pass"]["qr_token"]
    assert ticket_id.startswith("NQ-5-")

    # 4. Staff verifies guest's arrival QR pass -> +10 loyalty points credited to guest profile
    staff = await login_as(api_client, "staff.retail@nexq.app")
    verify = await api_client.post(
        "/api/v1/qr/verify",
        json={"qr_token": qr_token},
        headers=staff["headers"],
    )
    assert verify.status_code == 200, verify.text
    assert verify.json()["new_loyalty_points"] == 10

    # 5. Guest upgrades to permanent Customer account -> preserves active ticket and 10 points
    upgrade = await api_client.post(
        "/api/v1/auth/upgrade-guest",
        json={
            "name": "Converted Walk-In",
            "email": "converted.guest@nexq.app",
            "phone": "+919899990001",
            "password": "Password123!",
        },
        headers=guest_headers,
    )
    assert upgrade.status_code == 200, upgrade.text
    up_user = upgrade.json()["user"]
    assert up_user["is_guest"] is False
    assert up_user["loyalty_points"] == 10
    assert up_user["name"] == "Converted Walk-In"

    perm_headers = {"Authorization": f"Bearer {upgrade.json()['access_token']}"}
    tickets = (await api_client.get("/api/v1/tickets/my", headers=perm_headers)).json()["tickets"]
    assert len(tickets) == 1
    assert tickets[0]["ticket_id"] == ticket_id
    assert tickets[0]["arrived_verified"] is True

    # Upgraded account can now log in normally and cannot call upgrade-guest again
    login_perm = await api_client.post(
        "/api/v1/auth/login",
        json={"email": "converted.guest@nexq.app", "password": "Password123!"},
    )
    assert login_perm.status_code == 200

    re_upgrade = await api_client.post(
        "/api/v1/auth/upgrade-guest",
        json={
            "name": "Again",
            "email": "again@nexq.app",
            "phone": "+919899990002",
            "password": "Password123!",
        },
        headers=perm_headers,
    )
    assert re_upgrade.status_code == 409
