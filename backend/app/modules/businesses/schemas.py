"""Pydantic schemas for business settings, service/counter CRUD, and admin moderation."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field


class UpdateBusinessSettingsRequest(BaseModel):
    is_open: bool | None = None
    operating_hours: str | None = Field(default=None, max_length=100)
    holiday_note: str | None = Field(default=None, max_length=250)
    green_max_waiting: int | None = Field(default=None, ge=1, le=100)
    green_max_wait_mins: float | None = Field(default=None, gt=1.0, le=180.0)
    amber_max_waiting: int | None = Field(default=None, ge=2, le=200)
    amber_max_wait_mins: float | None = Field(default=None, gt=2.0, le=300.0)


class CreateQueueServiceRequest(BaseModel):
    service_type: str = Field(..., min_length=2, max_length=120)
    default_service_mins: float = Field(6.0, gt=0.5, le=120.0)
    num_counters: int = Field(1, ge=1, le=10)
    morning_slot_capacity: int = Field(15, ge=1, le=200)
    afternoon_slot_capacity: int = Field(15, ge=1, le=200)


class CreateCounterRequest(BaseModel):
    queue_id: UUID
    label: str | None = Field(default=None, max_length=64)


class AdminBusinessStatusRequest(BaseModel):
    approval_status: Literal["APPROVED", "PENDING", "SUSPENDED"]
    is_verified: bool | None = None
