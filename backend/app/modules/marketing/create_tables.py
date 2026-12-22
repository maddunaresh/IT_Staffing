"""Creates / updates the marketing tables:
MarketingSkills, Clients, Vendors, PrimeVendors, ImplementationPartners, Submissions, SubmissionHistory.

Run from the backend folder:
    python -m app.modules.marketing.create_tables

Safe to run again.
- If the Submissions table is from an earlier version, it asks before rebuilding it
  (rebuilding deletes those submissions).
- It updates the duplicate-check key of names already saved, so "Tek Systems" and
  "TekSystems" are treated as the same name from now on.
"""

from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session

from app.db.session import engine
from app.modules.marketing.models import (
    Client,
    ImplementationPartner,
    MarketingBase,
    MarketingSkill,
    PrimeVendor,
    Submission,
    SubmissionHistory,
    Vendor,
    name_key,
)

NAME_LISTS = [MarketingSkill, Client, Vendor, PrimeVendor, ImplementationPartner]
OLD_LAYOUT_COLUMNS = {"vendor_name", "client_name", "job_title"}
EXPECTED_LINKS = {  # Submissions column -> table it must point to
    "skill_id": "marketingskills",
    "vendor_id": "vendors",
    "prime_vendor_id": "primevendors",
    "implementation_partner_id": "implementationpartners",
    "client_id": "clients",
}


def rebuild_reason() -> str | None:
    """Why the existing Submissions table must be rebuilt, or None if it's fine / missing."""
    inspector = inspect(engine)
    if not inspector.has_table("Submissions", schema="dbo"):
        return None
    columns = {c["name"] for c in inspector.get_columns("Submissions", schema="dbo")}
    if OLD_LAYOUT_COLUMNS & columns:
        return "it has typed-in vendor/client names (first version)"
    for fk in inspector.get_foreign_keys("Submissions", schema="dbo"):
        column = fk["constrained_columns"][0] if len(fk["constrained_columns"]) == 1 else None
        expected = EXPECTED_LINKS.get(column)
        if expected and fk["referred_table"].lower() != expected:
            return f"its {column} points to the {fk['referred_table']} table (earlier version)"
    return None


def refresh_name_keys() -> None:
    """Re-calculate duplicate keys with the current rule (case and ALL spaces ignored)."""
    with Session(engine) as db:
        for model in NAME_LISTS:
            items = db.scalars(select(model).order_by(model.id)).all()
            seen: dict[str, object] = {}
            conflicts = []
            for item in items:
                key = name_key(item.name)
                if key in seen:
                    conflicts.append((seen[key], item))
                    continue
                seen[key] = item
            if conflicts:
                print(f"\n{model.__tablename__}: these names are now duplicates of each other "
                      "and were left unchanged. Rename or delete one of each pair:")
                for first, second in conflicts:
                    print(f"  id {first.id} '{first.name}'  and  id {second.id} '{second.name}'")
                continue
            changed = [item for item in items if item.name_key != name_key(item.name)]
            for item in changed:
                item.name_key = name_key(item.name)
            if changed:
                db.commit()
                print(f"{model.__tablename__}: updated duplicate check for {len(changed)} name(s).")


def main():
    # 1. Lists: skills, clients, vendors, prime vendors, implementation partners.
    MarketingBase.metadata.create_all(bind=engine, tables=[m.__table__ for m in NAME_LISTS])
    refresh_name_keys()

    # 2. Rebuild a Submissions table from an earlier version.
    reason = rebuild_reason()
    if reason:
        with engine.connect() as connection:
            rows = connection.execute(text("SELECT COUNT(*) FROM dbo.Submissions")).scalar_one()
        print(f"Found an earlier Submissions table: {reason}.")
        print(f"It has {rows} row(s). Rebuilding it for the new design deletes them and their history.")
        if input("Type REBUILD to continue: ").strip() != "REBUILD":
            raise SystemExit("Nothing changed.")
        MarketingBase.metadata.drop_all(
            bind=engine, tables=[SubmissionHistory.__table__, Submission.__table__], checkfirst=True
        )
        print("Old tables removed.")

    # 3. Create the submission tables (existing ones are left untouched).
    MarketingBase.metadata.create_all(bind=engine, tables=[Submission.__table__, SubmissionHistory.__table__])
    print("Marketing tables (MarketingSkills, Clients, Vendors, PrimeVendors, ImplementationPartners, "
          "Submissions, SubmissionHistory) are ready.")


if __name__ == "__main__":
    main()