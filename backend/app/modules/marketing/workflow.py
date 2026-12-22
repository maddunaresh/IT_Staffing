"""Submission workflow: every status, the stage it belongs to, and its rules.

A profile travels Vendor -> (Prime Vendor and/or Implementation Partner) -> Client.
Only profiles that reach the END CLIENT count as a submission.
"""

from dataclasses import dataclass
from typing import Literal

Stage = Literal["vendor", "prime_vendor", "implementation_partner", "client", "closed"]

STAGE_LABELS: dict[str, str] = {
    "vendor": "Vendor",
    "prime_vendor": "Prime Vendor",
    "implementation_partner": "Implementation Partner",
    "client": "Client",
    "closed": "Closed",
}


@dataclass(frozen=True)
class StatusInfo:
    stage: Stage
    outcome: Literal["in_progress", "rejected", "approved", "withdrawn"]
    requires_reason: bool = False
    reached_client: bool = False  # True = counts as a client submission
    needs_prime_vendor: bool = False
    needs_implementation_partner: bool = False


STATUSES: dict[str, StatusInfo] = {
    # Vendor stage
    "Submitted to Vendor": StatusInfo("vendor", "in_progress"),
    "Vendor Screening": StatusInfo("vendor", "in_progress"),
    "Vendor Rejected": StatusInfo("vendor", "rejected", requires_reason=True),
    # Prime Vendor stage (optional)
    "Submitted to PV": StatusInfo("prime_vendor", "in_progress", needs_prime_vendor=True),
    "PV Screening": StatusInfo("prime_vendor", "in_progress", needs_prime_vendor=True),
    "PV Rejected": StatusInfo("prime_vendor", "rejected", requires_reason=True, needs_prime_vendor=True),
    # Implementation Partner stage (optional)
    "Submitted to IP": StatusInfo("implementation_partner", "in_progress", needs_implementation_partner=True),
    "IP Screening": StatusInfo("implementation_partner", "in_progress", needs_implementation_partner=True),
    "IP Rejected": StatusInfo(
        "implementation_partner", "rejected", requires_reason=True, needs_implementation_partner=True
    ),
    # Client stage: from here on the profile COUNTS as a submission
    "Submitted to Client": StatusInfo("client", "in_progress", reached_client=True),
    "Client Rejected": StatusInfo("client", "rejected", requires_reason=True, reached_client=True),
    "Client Approved": StatusInfo("client", "approved", reached_client=True),
    # Any time
    "Withdrawn": StatusInfo("closed", "withdrawn", requires_reason=True),
}

SubmissionStatus = Literal[
    "Submitted to Vendor",
    "Vendor Screening",
    "Vendor Rejected",
    "Submitted to PV",
    "PV Screening",
    "PV Rejected",
    "Submitted to IP",
    "IP Screening",
    "IP Rejected",
    "Submitted to Client",
    "Client Rejected",
    "Client Approved",
    "Withdrawn",
]

INITIAL_STATUS = "Submitted to Vendor"

# Statuses where the submission is finished (no more updates expected).
CLOSED_STATUSES = {name for name, info in STATUSES.items() if info.outcome != "in_progress"}
REJECTED_STATUSES = {name for name, info in STATUSES.items() if info.outcome == "rejected"}
CLIENT_STATUSES = {name for name, info in STATUSES.items() if info.reached_client}


def status_catalog() -> list[dict]:
    """Everything the frontend needs to build status dropdowns and badges."""
    return [
        {
            "status": name,
            "stage": info.stage,
            "stage_label": STAGE_LABELS[info.stage],
            "outcome": info.outcome,
            "requires_reason": info.requires_reason,
            "counts_as_submission": info.reached_client,
            "needs_prime_vendor": info.needs_prime_vendor,
            "needs_implementation_partner": info.needs_implementation_partner,
        }
        for name, info in STATUSES.items()
    ]