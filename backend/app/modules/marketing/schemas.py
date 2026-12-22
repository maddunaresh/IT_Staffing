from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.modules.marketing.workflow import STATUSES, SubmissionStatus

PositiveId = Annotated[int, Field(strict=True, gt=0)]
Rate = Annotated[Decimal | None, Field(default=None, ge=0, le=99999999, max_digits=10, decimal_places=2)]
LongText = Annotated[str | None, Field(default=None, max_length=4000)]


class InputModel(BaseModel):
    # Unknown fields are rejected and spaces are trimmed; "" becomes None for optional text.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="before")
    @classmethod
    def blank_strings_to_none(cls, data):
        if isinstance(data, dict):
            return {k: (None if isinstance(v, str) and not v.strip() else v) for k, v in data.items()}
        return data


class SubmissionCreate(InputModel):
    consultant_id: PositiveId
    # Managers / Super Admins may record a submission for a marketer.
    # Marketers leave this out (or send their own id): it is always themselves.
    marketer_id: PositiveId | None = None

    skill_id: PositiveId  # from /marketing/GetSkills
    rate: Rate  # $/hr

    vendor_id: PositiveId  # from /marketing/GetVendors (required)
    prime_vendor_id: PositiveId | None = None  # from /marketing/GetPrimeVendors (optional)
    implementation_partner_id: PositiveId | None = None  # from /marketing/GetImplementationPartners (optional)
    client_id: PositiveId  # from /marketing/GetClients (required)

    submitted_on: date | None = None  # defaults to today
    notes: LongText


class SubmissionDetailsUpdate(InputModel):
    """Send only the fields that change. Status changes use UpdateSubmissionStatus.
    Send null for prime_vendor_id / implementation_partner_id to remove them."""

    skill_id: PositiveId | None = None
    rate: Rate
    vendor_id: PositiveId | None = None
    prime_vendor_id: PositiveId | None = None
    implementation_partner_id: PositiveId | None = None
    client_id: PositiveId | None = None
    submitted_on: date | None = None
    notes: LongText


class StatusUpdate(InputModel):
    status: SubmissionStatus
    reason: Annotated[str | None, Field(default=None, max_length=1000)]  # required for rejections / withdrawn
    notes: LongText
    effective_date: date | None = None  # the day it happened; defaults to today

    # Optional: set the PV / IP in the same step that moves the profile to them.
    prime_vendor_id: PositiveId | None = None
    implementation_partner_id: PositiveId | None = None

    @model_validator(mode="after")
    def reason_when_required(self):
        if STATUSES[self.status].requires_reason and not self.reason:
            raise ValueError(f"A reason is required when the status is '{self.status}'")
        return self


class RefOut(BaseModel):
    """A lookup or person: id + name."""

    id: int
    name: str


PersonOut = RefOut


class ConsultantOut(BaseModel):
    id: int
    name: str
    email: str
    phone: str


class SubmissionOut(BaseModel):
    submission_id: int
    consultant: ConsultantOut
    marketer: RefOut
    skill: RefOut
    rate: Decimal | None

    vendor: RefOut
    prime_vendor: RefOut | None
    implementation_partner: RefOut | None
    client: RefOut

    status: str
    stage: str
    outcome: str
    rejection_reason: str | None
    notes: str | None

    submitted_on: date
    client_submitted_on: date | None
    counts_as_submission: bool

    created_at: datetime | None
    updated_at: datetime | None
    updated_by: RefOut | None


class HistoryOut(BaseModel):
    history_id: int
    action: str
    from_status: str | None
    to_status: str
    reason: str | None
    notes: str | None
    effective_date: date
    changed_by: RefOut
    changed_at: datetime | None


class SubmissionDetailOut(SubmissionOut):
    history: list[HistoryOut]


class SubmissionPage(BaseModel):
    items: list[SubmissionOut]
    total: int
    offset: int
    limit: int