"""Pydantic schemas for virtual queue joining and appointment booking."""

from __future__ import annotations

from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class JoinQueueRequest(BaseModel):
    is_priority_pass: bool = False


class GuestJoinQueueRequest(BaseModel):
    name: str | None = Field(default=None, max_length=150)
    phone: str | None = Field(default=None, max_length=30)
    is_priority_pass: bool = False
    language: Literal["EN", "HI", "TE"] = "EN"


class BookAppointmentRequest(BaseModel):
    queue_id: UUID
    slot_date: date
    slot_period: Literal["MORNING", "AFTERNOON"]
    is_priority_pass: bool = False
