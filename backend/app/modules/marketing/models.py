from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, Index, Integer, Numeric, Unicode, UnicodeText, func
from sqlalchemy.dialects.mssql import DATETIME2
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class MarketingBase(DeclarativeBase):
    pass


class ExistingUser(MarketingBase):
    """Reference to the Users table already created for login."""

    __tablename__ = "Users"
    __table_args__ = {"schema": "dbo"}

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)


class ExistingConsultant(MarketingBase):
    """Reference to the Consultants table created by the recruiting module."""

    __tablename__ = "Consultants"
    __table_args__ = {"schema": "dbo"}

    consultant_id: Mapped[int] = mapped_column(Integer, primary_key=True)


def name_key(name: str) -> str:
    """Duplicate check key: lower-case with ALL spaces removed.
    "Tek Systems", "TEKSYSTEMS" and " tek  systems " all give "teksystems"."""
    return "".join(name.split()).casefold()


class MarketingSkill(MarketingBase):
    """Skills used by marketing (submissions now, interviews later).
    Separate from the recruiting skill list (dbo.Skills) used when adding consultants."""

    __tablename__ = "MarketingSkills"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column("skill_id", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Unicode(100), nullable=False)
    name_key: Mapped[str] = mapped_column(Unicode(256), unique=True, nullable=False)


class Client(MarketingBase):
    """End clients (e.g. Bank of America)."""

    __tablename__ = "Clients"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column("client_id", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Unicode(150), nullable=False)
    name_key: Mapped[str] = mapped_column(Unicode(256), unique=True, nullable=False)


class Vendor(MarketingBase):
    """Vendors: the first company a marketer sends the profile to."""

    __tablename__ = "Vendors"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column("vendor_id", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Unicode(150), nullable=False)
    name_key: Mapped[str] = mapped_column(Unicode(256), unique=True, nullable=False)


class PrimeVendor(MarketingBase):
    """Prime Vendors (PV): optional step between the vendor and the client."""

    __tablename__ = "PrimeVendors"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column("prime_vendor_id", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Unicode(150), nullable=False)
    name_key: Mapped[str] = mapped_column(Unicode(256), unique=True, nullable=False)


class ImplementationPartner(MarketingBase):
    """Implementation Partners (IP): optional step between the vendor and the client."""

    __tablename__ = "ImplementationPartners"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column("implementation_partner_id", Integer, primary_key=True)
    name: Mapped[str] = mapped_column(Unicode(150), nullable=False)
    name_key: Mapped[str] = mapped_column(Unicode(256), unique=True, nullable=False)


class Submission(MarketingBase):
    """One consultant profile sent by a marketer for one requirement."""

    __tablename__ = "Submissions"
    __table_args__ = (
        Index("IX_Submissions_marketer_client_date", "marketer_id", "client_submitted_on"),
        {"schema": "dbo"},
    )

    submission_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    consultant_id: Mapped[int] = mapped_column(ForeignKey("dbo.Consultants.consultant_id"), index=True)
    marketer_id: Mapped[int] = mapped_column(ForeignKey("dbo.Users.user_id"), index=True)

    skill_id: Mapped[int] = mapped_column(ForeignKey("dbo.MarketingSkills.skill_id"), index=True)
    rate: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))  # $/hr

    # Chain: vendor and client are required; prime vendor and implementation partner are optional.
    vendor_id: Mapped[int] = mapped_column(ForeignKey("dbo.Vendors.vendor_id"), index=True)
    prime_vendor_id: Mapped[int | None] = mapped_column(ForeignKey("dbo.PrimeVendors.prime_vendor_id"))
    implementation_partner_id: Mapped[int | None] = mapped_column(
        ForeignKey("dbo.ImplementationPartners.implementation_partner_id")
    )
    client_id: Mapped[int] = mapped_column(ForeignKey("dbo.Clients.client_id"), index=True)

    # Progress
    status: Mapped[str] = mapped_column(Unicode(40), index=True)
    rejection_reason: Mapped[str | None] = mapped_column(UnicodeText)
    notes: Mapped[str | None] = mapped_column(UnicodeText)

    # Dates used by the reports
    submitted_on: Mapped[date] = mapped_column(Date, index=True)  # sent to the vendor
    client_submitted_on: Mapped[date | None] = mapped_column(Date, index=True)  # reached the end client

    created_by: Mapped[int] = mapped_column(ForeignKey("dbo.Users.user_id"))
    created_at: Mapped[datetime] = mapped_column(DATETIME2, server_default=func.sysutcdatetime())
    updated_by: Mapped[int] = mapped_column(ForeignKey("dbo.Users.user_id"))
    updated_at: Mapped[datetime] = mapped_column(DATETIME2, server_default=func.sysutcdatetime())


class SubmissionHistory(MarketingBase):
    """Every change to a submission: what changed, why, who did it and when."""

    __tablename__ = "SubmissionHistory"
    __table_args__ = {"schema": "dbo"}

    history_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    submission_id: Mapped[int] = mapped_column(ForeignKey("dbo.Submissions.submission_id"), index=True)
    action: Mapped[str] = mapped_column(Unicode(20))  # created | status_changed | note | details_updated
    from_status: Mapped[str | None] = mapped_column(Unicode(40))
    to_status: Mapped[str] = mapped_column(Unicode(40))
    reason: Mapped[str | None] = mapped_column(UnicodeText)
    notes: Mapped[str | None] = mapped_column(UnicodeText)
    effective_date: Mapped[date] = mapped_column(Date)  # the day it happened
    changed_by: Mapped[int] = mapped_column(ForeignKey("dbo.Users.user_id"))
    changed_at: Mapped[datetime] = mapped_column(DATETIME2, server_default=func.sysutcdatetime())