"""Phase 2 tests: walk-in guest join, single-ticket JWT scoping, rate limiting, TV board, and wrong-store QR."""

from __future__ import annotations

import pytest

from app.modules.queue.router import reset_guest_join_rate_limiter
from tests.conftest import login_as


@pytest.mark.asyncio
async def test_guest_walkin_join_and_single_ticket_scoping(api_client):
    reset_guest_join_rate_limiter()
    discover = (
        await api_client.get("/api/v1/discover?lat=17.3850&lng=78.4867&radius_km=15")
    ).json()
    biz = discover["businesses"][0]
    q_id = biz["queues"][0]["queue_id"]

    # 1. Missing both name and phone -> 422
    bad_req = await api_client.post(f"/api/v1/queues/{q_id}/guest-join", json={})
    assert bad_req.status_code == 422

    # 2. First guest joins with minimal name only
    g1 = await api_client.post(
        f"/api/v1/queues/{q_id}/guest-join",
        json={"name": "Walk-In One"},
    )
    assert g1.status_code == 201, g1.text
    g1_data = g1.json()
    assert g1_data["scope"] == "ticket"
    t1_id = g1_data["ticket"]["ticket_id"]
    t1_headers = {"Authorization": f"Bearer {g1_data['ticket_token']}"}

    # 3. Second guest joins with phone only
    g2 = await api_client.post(
        f"/api/v1/queues/{q_id}/guest-join",
        json={"phone": "+919876543210"},
    )
    assert g2.status_code == 201, g2.text
    t2_id = g2.json()["ticket"]["ticket_id"]

    # 4. Single-ticket token CAN read its own ticket
    own = await api_client.get(f"/api/v1/tickets/{t1_id}", headers=t1_headers)
    assert own.status_code == 200
    assert own.json()["ticket"]["ticket_id"] == t1_id

    # 5. Single-ticket token CANNOT read or cancel another ticket
    other_read = await api_client.get(f"/api/v1/tickets/{t2_id}", headers=t1_headers)
    assert other_read.status_code == 403
    other_leave = await api_client.post(f"/api/v1/tickets/{t2_id}/leave", headers=t1_headers)
    assert other_leave.status_code == 403

    # 6. Single-ticket token CANNOT access full account, staff, or owner endpoints
    for path in (
        "/api/v1/auth/me",
        "/api/v1/tickets/my",
        "/api/v1/staff/workspace",
        "/api/v1/owner/dashboard",
    ):
        resp = await api_client.get(path, headers=t1_headers)
        assert resp.status_code == 403, f"Expected 403 for {path}, got {resp.status_code}"

    # 7. Single-ticket token CAN cancel its own ticket
    leave_own = await api_client.post(f"/api/v1/tickets/{t1_id}/leave", headers=t1_headers)
    assert leave_own.status_code == 200
    assert leave_own.json()["ticket"]["status"] == "CANCELLED"


@pytest.mark.asyncio
async def test_guest_join_respects_gatekeeper_and_rate_limit(api_client):
    reset_guest_join_rate_limiter()
    staff = await login_as(api_client, "staff@nexq.app")
    ws = (await api_client.get("/api/v1/staff/workspace", headers=staff["headers"])).json()
    q_id = ws["queues"][0]["queue_id"]

    # Pause queue via Gatekeeper -> guest join rejected with 409
    await api_client.patch(
        f"/api/v1/staff/queues/{q_id}/gatekeeper",
        json={"is_paused": True},
        headers=staff["headers"],
    )
    paused_resp = await api_client.post(
        f"/api/v1/queues/{q_id}/guest-join",
        json={"name": "Blocked Walk-In"},
    )
    assert paused_resp.status_code == 409
    assert paused_resp.json()["error"]["code"] == "QUEUE_GATEKEEPER_PAUSED"

    # Resume queue and hit rate limit (>10 per minute)
    await api_client.patch(
        f"/api/v1/staff/queues/{q_id}/gatekeeper",
        json={"is_paused": False},
        headers=staff["headers"],
    )
    reset_guest_join_rate_limiter()
    statuses = []
    for i in range(11):
        r = await api_client.post(
            f"/api/v1/queues/{q_id}/guest-join",
            json={"name": f"Rate Test {i}"},
        )
        statuses.append(r.status_code)
    assert statuses[:10].count(201) == 10
    assert statuses[10] == 429
    reset_guest_join_rate_limiter()


@pytest.mark.asyncio
async def test_public_tv_board_is_zero_pii_and_wrong_store_qr_rejected(api_client):
    reset_guest_join_rate_limiter()
    discover = (
        await api_client.get("/api/v1/discover?lat=17.3850&lng=78.4867&radius_km=15")
    ).json()
    biz_a = discover["businesses"][0]
    biz_b = discover["businesses"][1]
    q_a_id = biz_a["queues"][0]["queue_id"]

    joined = await api_client.post(
        f"/api/v1/queues/{q_a_id}/guest-join",
        json={"name": "Secret Guest Name", "phone": "+919999888877"},
    )
    assert joined.status_code == 201
    qr_a = joined.json()["qr_pass"]["qr_token"]

    # Public TV board returns business + queues + waiting list without leaking PII
    board = await api_client.get(f"/api/v1/businesses/{biz_a['business_id']}/board")
    assert board.status_code == 200, board.text
    raw = board.text
    assert "Secret Guest Name" not in raw
    assert "+919999888877" not in raw
    data = board.json()
    assert "now_serving" in data
    assert "next_in_line" in data
    assert "queues" in data

    # Staff from a different business cannot verify QR from biz_a -> 403
    staff_other = await login_as(api_client, "staff.retail@nexq.app")
    if staff_other["user"]["staff_business_id"] != biz_a["business_id"]:
        wrong = await api_client.post(
            "/api/v1/qr/verify",
            json={"qr_token": qr_a},
            headers=staff_other["headers"],
        )
        assert wrong.status_code == 403
    else:
        staff_apollo = await login_as(api_client, "staff@nexq.app")
        joined_b = await api_client.post(
            f"/api/v1/queues/{biz_b['queues'][0]['queue_id']}/guest-join",
            json={"name": "Other Venue Guest"},
        )
        wrong = await api_client.post(
            "/api/v1/qr/verify",
            json={"qr_token": joined_b.json()["qr_pass"]["qr_token"]},
            headers=staff_apollo["headers"],
        )
        assert wrong.status_code == 403
