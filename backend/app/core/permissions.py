"""Who can do what - the ONLY place where roles are turned into permissions.

Endpoints never check role names. They ask for a permission:

    @router.post("/consultants", dependencies=[Depends(require_permission(Permission.CONSULTANTS_EDIT))])

To change what a role can do, change ROLE_PERMISSIONS below - nothing else.
The frontend receives the user's permissions from /auth/me and shows or hides
buttons from them, so both sides always agree.
"""

from enum import Enum


class Role(str, Enum):  # (str, Enum) instead of StrEnum so it works on Python 3.10
    # Values are the role_name values stored in dbo.Roles.
    SUPER_ADMIN = "Super Admin"
    MANAGER = "Manager"
    RECRUITER = "Recruiter"
    MARKETER = "Bench Sales Marketer"


class Permission(str, Enum):
    # Employees
    EMPLOYEES_VIEW = "employees.view"
    EMPLOYEES_ONBOARD_MANAGER = "employees.onboard_manager"
    EMPLOYEES_ONBOARD_STAFF = "employees.onboard_staff"  # recruiters and marketers

    # Consultants (profiles, documents, hotlist)
    CONSULTANTS_VIEW = "consultants.view"
    CONSULTANTS_EDIT = "consultants.edit"  # onboard, update, upload documents
    HOTLIST_MANAGE = "hotlist.manage"  # add to / remove from hotlist

    # Submissions
    SUBMISSIONS_VIEW_ALL = "submissions.view_all"
    SUBMISSIONS_VIEW_OWN = "submissions.view_own"  # only the marketer's own submissions
    SUBMISSIONS_EDIT = "submissions.edit"
    SUBMISSION_COUNTS_OWN_CONSULTANTS = "submissions.counts_own_consultants"  # recruiter

    # Interviews
    INTERVIEWS_VIEW = "interviews.view"
    INTERVIEWS_EDIT = "interviews.edit"

    # Shared lists (skills, clients, vendors, ...)
    LISTS_EDIT = "lists.edit"

    # Dashboards
    DASHBOARD_MANAGEMENT = "dashboard.management"
    DASHBOARD_STAFF = "dashboard.staff"


P = Permission

_MANAGEMENT = {
    P.EMPLOYEES_VIEW,
    P.EMPLOYEES_ONBOARD_STAFF,
    P.CONSULTANTS_VIEW,
    P.CONSULTANTS_EDIT,
    P.HOTLIST_MANAGE,
    P.SUBMISSIONS_VIEW_ALL,
    P.SUBMISSIONS_EDIT,
    P.INTERVIEWS_VIEW,
    P.INTERVIEWS_EDIT,
    P.LISTS_EDIT,
    P.DASHBOARD_MANAGEMENT,
}

ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    # Admin: everything.
    Role.SUPER_ADMIN: frozenset(Permission),
    # Manager: everything except onboarding other managers.
    Role.MANAGER: frozenset(_MANAGEMENT),
    Role.RECRUITER: frozenset({
        P.CONSULTANTS_VIEW,
        P.CONSULTANTS_EDIT,
        P.HOTLIST_MANAGE,
        P.SUBMISSION_COUNTS_OWN_CONSULTANTS,
        P.INTERVIEWS_VIEW,
        P.LISTS_EDIT,
        P.DASHBOARD_STAFF,
    }),
    Role.MARKETER: frozenset({
        P.CONSULTANTS_VIEW,
        P.SUBMISSIONS_VIEW_OWN,
        P.SUBMISSIONS_EDIT,
        P.INTERVIEWS_VIEW,
        P.INTERVIEWS_EDIT,
        P.LISTS_EDIT,
        P.DASHBOARD_STAFF,
    }),
}

# Which role a permission lets you onboard.
ONBOARD_PERMISSION_FOR_ROLE: dict[Role, Permission] = {
    Role.MANAGER: P.EMPLOYEES_ONBOARD_MANAGER,
    Role.RECRUITER: P.EMPLOYEES_ONBOARD_STAFF,
    Role.MARKETER: P.EMPLOYEES_ONBOARD_STAFF,
}


def permissions_for(role_names: list[str]) -> set[Permission]:
    """All permissions of a user. Unknown role names give nothing."""
    result: set[Permission] = set()
    for name in role_names:
        try:
            result |= ROLE_PERMISSIONS[Role(name)]
        except ValueError:
            continue
    return result


def onboardable_roles(permissions: set[Permission]) -> list[Role]:
    """Roles this user may give to a new employee (Super Admin is never onboarded)."""
    return [role for role, needed in ONBOARD_PERMISSION_FOR_ROLE.items() if needed in permissions]