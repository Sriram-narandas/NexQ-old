"""Pydantic schemas for advance appointment slot booking."""

from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class BookAppointmentRequest(BaseModel):
    queue_id: UUID
    slot_date: date
    slot_period: Literal["MORNING", "AFTERNOON"]
    is_priority_pass: bool = False
