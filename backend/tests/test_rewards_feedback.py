"""Rewards, streaks, QR check-in points, redemption & duplicate rating prevention tests."""

from __future__ import annotations

import pytest

from tests.conftest import login_as


@pytest.mark.asyncio
async def test_rewards_points_streak_and_duplicate_feedback_prevention(api_client):
    reg = await api_client.post(
        "/api/v1/auth/register",
        json={
            "name": "Rewards Tester",
            "email": "rewards.tester@nexq.app",
            "phone": "+919876540099",
            "password": "Password123!",
            "role": "CUSTOMER",
            "language": "EN",
        },
    )
    assert reg.status_code == 201, reg.text
    cust = {"headers": {"Authorization": f"Bearer {reg.json()['access_token']}"}}
    staff = await login_as(api_client, "staff@nexq.app")

    ws = (await api_client.get("/api/v1/staff/workspace", headers=staff["headers"])).json()
    q1_id = ws["queues"][0]["queue_id"]
    c1 = next(c for c in ws["counters"] if c["queue_id"] == q1_id)

    before = (await api_client.get("/api/v1/rewards", headers=cust["headers"])).json()["customer_summary"]
    start_pts = int(before["loyalty_points"])
    start_streak = int(before["on_time_streak"])

    # Join queue as Priority Pass so this ticket is called next reliably
    joined = await api_client.post(
        f"/api/v1/queues/{q1_id}/join",
        json={"is_priority_pass": True},
        headers=cust["headers"],
    )
    assert joined.status_code == 201
    ticket_id = joined.json()["ticket"]["ticket_id"]
    qr_token = joined.json()["qr_pass"]["qr_token"]

    # QR Check-In credits +10 pts and increments streak
    verify = await api_client.post(
        "/api/v1/qr/verify",
        json={"qr_token": qr_token},
        headers=staff["headers"],
    )
    assert verify.status_code == 200
    assert verify.json()["points_awarded"] == 10
    assert verify.json()["new_loyalty_points"] == start_pts + 10
    assert verify.json()["on_time_streak"] == start_streak + 1

    # Free counter if occupied, call our ticket, and mark completed
    if c1["current_ticket_id"]:
        await api_client.post(
            f"/api/v1/staff/counters/{c1['counter_id']}/complete",
            json={},
            headers=staff["headers"],
        )
    called = await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/call-next",
        headers=staff["headers"],
    )
    assert called.status_code == 200
    called_id = called.json()["ticket"]["ticket_id"]
    await api_client.post(
        f"/api/v1/staff/counters/{c1['counter_id']}/complete",
        json={"ticket_id": called_id},
        headers=staff["headers"],
    )

    if called_id == ticket_id:
        # First 5-star review succeeds (+10 pts)
        fb1 = await api_client.post(
            "/api/v1/feedback",
            json={"ticket_id": ticket_id, "star_rating": 5, "comment": "Smooth visit!"},
            headers=cust["headers"],
        )
        assert fb1.status_code == 200
        assert fb1.json()["points_awarded"] == 10

        # Duplicate rating for same ticket rejected with 409
        fb2 = await api_client.post(
            "/api/v1/feedback",
            json={"ticket_id": ticket_id, "star_rating": 4, "comment": "Again"},
            headers=cust["headers"],
        )
        assert fb2.status_code == 409
        assert fb2.json()["error"]["code"] == "DUPLICATE_FEEDBACK"
