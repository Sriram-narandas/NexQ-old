"""Counter & staff state transition tests: Call Next, Complete, No-Show, Pause/Resume & status."""

from __future__ import annotations

import pytest

from tests.conftest import login_as


@pytest.mark.asyncio
async def test_counter_lifecycle_call_complete_noshow_and_gatekeeper(api_client):
    staff = await login_as(api_client, "staff@nexq.app")
    cust1 = await login_as(api_client, "customer@nexq.app")
    cust2 = await login_as(api_client, "cust15@nexq.app")

    ws = (await api_client.get("/api/v1/staff/workspace", headers=staff["headers"])).json()
    q1_id = ws["queues"][0]["queue_id"]
    c1 = next(c for c in ws["counters"] if c["queue_id"] == q1_id)

    # Clear any currently called ticket first
    if c1["current_ticket_id"]:
        done = await api_client.post(
            f"/api/v1/staff/counters/{c1['counter_id']}/complete",
            json={},
            headers=staff["headers"],
        )
        assert done.status_code == 200

    # Ensure two fresh waiting customers
    j1 = await api_client.post(f"/api/v1/queues/{q1_id}/join", json={}, headers=cust1["headers"])
    j2 = await api_client.post(f"/api/v1/queues/{q1_id}/join", json={}, headers=cust2["headers"])
    assert j1.status_code in (201, 409)
    assert j2.status_code in (201, 409)

    # Gatekeeper pause blocks new remote joins
    pause = await api_client.patch(
        f"/api/v1/staff/queues/{q1_id}/gatekeeper",
        json={"is_paused": True},
        headers=staff["headers"],
    )
    assert pause.status_code == 200
    assert pause.json()["queue"]["is_gatekeeper_paused"] is True

    cust3 = await login_as(api_client, "rahul@nexq.app")
    blocked = await api_client.post(f"/api/v1/queues/{q1_id}/join", json={}, headers=cust3["headers"])
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "QUEUE_GATEKEEPER_PAUSED"

    # Resume gatekeeper
    resume = await api_client.patch(
        f"/api/v1/staff/queues/{q1_id}/gatekeeper",
        json={"is_paused": False},
        headers=staff["headers"],
    )
    assert resume.status_code == 200
    assert resume.json()["queue"]["is_gatekeeper_paused"] is False

    # Call Next -> Complete
    call1 = await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/call-next",
        headers=staff["headers"],
    )
    assert call1.status_code == 200
    complete1 = await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/complete",
        json={},
        headers=staff["headers"],
    )
    assert complete1.status_code == 200
    assert "rolling_avg_service_mins" in complete1.json()

    # Call Next -> Skip / No-Show
    call2 = await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/call-next",
        headers=staff["headers"],
    )
    assert call2.status_code == 200
    noshow = await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/no-show",
        json={},
        headers=staff["headers"],
    )
    assert noshow.status_code == 200

    # Counter status toggle ACTIVE -> IDLE -> CLOSED
    for st in ("IDLE", "CLOSED", "ACTIVE"):
        upd = await api_client.patch(
            f"/api/v1/staff/counters/{c1['counter_id']}/status",
            json={"status": st},
            headers=staff["headers"],
        )
        assert upd.status_code == 200
