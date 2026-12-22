"""Sign-in security, first-login password change, and who can onboard whom."""

import pytest

from app.core.passwords import password_problems
from app.core.permissions import Permission, Role, permissions_for
from tests.conftest import PASSWORD, auth, sign_in

NEW_EMPLOYEE = {
    "first_name": "Naveen", "last_name": "Kumar",
    "phone_number": "+1 555 010 0200", "email": "Naveen@Company.com",
}


@pytest.fixture()
def sent_emails(monkeypatch):
    emails = []
    monkeypatch.setattr(
        "app.modules.users.service.send_new_user_email",
        lambda **kwargs: emails.append(kwargs),
    )
    return emails


# ---------- Permissions map ----------

def test_manager_has_everything_except_onboarding_managers():
    admin = permissions_for([Role.SUPER_ADMIN])
    manager = permissions_for([Role.MANAGER])
    assert admin - manager == {Permission.EMPLOYEES_ONBOARD_MANAGER, Permission.DASHBOARD_STAFF,
                               Permission.SUBMISSIONS_VIEW_OWN, Permission.SUBMISSION_COUNTS_OWN_CONSULTANTS}


def test_recruiter_cannot_see_submissions_and_marketer_cannot_hotlist():
    recruiter = permissions_for([Role.RECRUITER])
    marketer = permissions_for([Role.MARKETER])
    assert Permission.SUBMISSIONS_VIEW_ALL not in recruiter
    assert Permission.SUBMISSIONS_VIEW_OWN not in recruiter
    assert Permission.SUBMISSION_COUNTS_OWN_CONSULTANTS in recruiter
    assert Permission.HOTLIST_MANAGE not in marketer
    assert Permission.SUBMISSIONS_VIEW_OWN in marketer
    assert Permission.SUBMISSIONS_VIEW_ALL not in marketer


# ---------- Password rule ----------

@pytest.mark.parametrize("password", ["short1!A", "alllowercase1!", "ALLUPPERCASE1!", "NoNumbers!!xx", "NoSymbols123xx", "Password123!"])
def test_weak_passwords_are_rejected(password):
    assert password_problems(password)


def test_password_with_own_name_is_rejected():
    assert "not your name or email" in password_problems("Naveen#2026xyz", email="naveen@company.com")


def test_strong_password_is_accepted():
    assert password_problems("Blue-Train!42river") == []


# ---------- Onboarding ----------

def test_admin_can_onboard_a_manager(client, make_user, sent_emails):
    make_user("admin@company.com", Role.SUPER_ADMIN)
    token = sign_in(client, "admin@company.com")["access_token"]

    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Manager"}, headers=auth(token))

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email"] == "naveen@company.com"
    assert body["must_change_password"] is True
    assert body["created_by"] == "Admin Test"
    assert sent_emails[0]["to_address"] == "naveen@company.com"


def test_manager_can_onboard_recruiters_and_marketers_but_not_managers(client, make_user, sent_emails):
    make_user("manager@company.com", Role.MANAGER)
    login = sign_in(client, "manager@company.com")
    assert login["user"]["onboard_roles"] == ["Recruiter", "Bench Sales Marketer"]
    token = login["access_token"]

    for index, role in enumerate(["Recruiter", "Bench Sales Marketer"]):
        employee = {**NEW_EMPLOYEE, "email": f"staff{index}@company.com", "role": role}
        assert client.post("/admin/users", json=employee, headers=auth(token)).status_code == 201

    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Manager"}, headers=auth(token))
    assert response.status_code == 403
    assert "Manager" in response.json()["detail"]


def test_nobody_can_onboard_a_super_admin(client, make_user, sent_emails):
    make_user("admin@company.com", Role.SUPER_ADMIN)
    token = sign_in(client, "admin@company.com")["access_token"]
    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Super Admin"}, headers=auth(token))
    assert response.status_code == 403


@pytest.mark.parametrize("role", [Role.RECRUITER, Role.MARKETER])
def test_recruiters_and_marketers_cannot_onboard_or_view_employees(client, make_user, sent_emails, role):
    make_user("staff@company.com", role)
    token = sign_in(client, "staff@company.com")["access_token"]
    assert client.get("/admin/users", headers=auth(token)).status_code == 403
    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Recruiter"}, headers=auth(token))
    assert response.status_code == 403


def test_duplicate_email_is_rejected_ignoring_case(client, make_user, sent_emails):
    make_user("admin@company.com", Role.SUPER_ADMIN)
    make_user("naveen@company.com", Role.RECRUITER)
    token = sign_in(client, "admin@company.com")["access_token"]
    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Recruiter"}, headers=auth(token))
    assert response.status_code == 409


def test_failed_email_does_not_create_the_employee(client, make_user, monkeypatch):
    from app.core.email import EmailNotSentError

    def fail(**_):
        raise EmailNotSentError("SMTP down")

    monkeypatch.setattr("app.modules.users.service.send_new_user_email", fail)
    make_user("admin@company.com", Role.SUPER_ADMIN)
    token = sign_in(client, "admin@company.com")["access_token"]

    response = client.post("/admin/users", json={**NEW_EMPLOYEE, "role": "Recruiter"}, headers=auth(token))
    assert response.status_code == 502
    emails = [u["email"] for u in client.get("/admin/users", headers=auth(token)).json()]
    assert "naveen@company.com" not in emails


# ---------- First sign-in ----------

def test_new_employee_must_change_password_before_doing_anything(client, make_user):
    make_user("naveen@company.com", Role.MARKETER, must_change=True)
    login = sign_in(client, "naveen@company.com")
    token = login["access_token"]

    assert login["user"]["must_change_password"] is True
    assert client.get("/auth/me", headers=auth(token)).status_code == 200
    blocked = client.get("/marketing/GetSubmissions", headers=auth(token))
    assert blocked.status_code == 403
    assert "change your temporary password" in blocked.json()["detail"]


def test_change_password_checks_current_password_and_strength(client, make_user):
    make_user("naveen@company.com", Role.MARKETER, must_change=True)
    token = sign_in(client, "naveen@company.com")["access_token"]

    wrong = client.post("/auth/change-password", headers=auth(token),
                        json={"current_password": "nope", "new_password": "Blue-Train!42river"})
    assert wrong.status_code == 400

    weak = client.post("/auth/change-password", headers=auth(token),
                       json={"current_password": PASSWORD, "new_password": "weakpass"})
    assert weak.status_code == 422
    assert "at least 12 characters" in weak.json()["detail"]

    same = client.post("/auth/change-password", headers=auth(token),
                       json={"current_password": PASSWORD, "new_password": PASSWORD})
    assert same.status_code == 422


def test_changing_password_signs_out_old_sessions(client, make_user):
    make_user("naveen@company.com", Role.MARKETER, must_change=True)
    old_token = sign_in(client, "naveen@company.com")["access_token"]
    other_browser = sign_in(client, "naveen@company.com")["access_token"]

    response = client.post("/auth/change-password", headers=auth(old_token),
                           json={"current_password": PASSWORD, "new_password": "Blue-Train!42river"})
    assert response.status_code == 200
    new = response.json()
    assert new["user"]["must_change_password"] is False

    assert client.get("/auth/me", headers=auth(old_token)).status_code == 401
    assert client.get("/auth/me", headers=auth(other_browser)).status_code == 401
    assert client.get("/auth/me", headers=auth(new["access_token"])).status_code == 200
    # Old password no longer works, new one does.
    assert client.post("/auth/login", json={"email": "naveen@company.com", "password": PASSWORD}).status_code == 401
    sign_in(client, "naveen@company.com", "Blue-Train!42river")


# ---------- Lockout and rate limit ----------

def test_five_wrong_passwords_lock_the_account(client, make_user):
    make_user("naveen@company.com", Role.RECRUITER)
    for _ in range(4):
        r = client.post("/auth/login", json={"email": "naveen@company.com", "password": "wrong"})
        assert r.status_code == 401
    r = client.post("/auth/login", json={"email": "naveen@company.com", "password": "wrong"})
    assert r.status_code == 423

    # Even the right password is refused while locked.
    r = client.post("/auth/login", json={"email": "naveen@company.com", "password": PASSWORD})
    assert r.status_code == 423
    assert "locked" in r.json()["detail"]


def test_unknown_email_and_wrong_password_get_the_same_message(client, make_user):
    make_user("naveen@company.com", Role.RECRUITER)
    a = client.post("/auth/login", json={"email": "nobody@company.com", "password": "x"})
    b = client.post("/auth/login", json={"email": "naveen@company.com", "password": "x"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_deactivated_employee_cannot_sign_in_or_use_old_token(client, make_user, db):
    user = make_user("naveen@company.com", Role.RECRUITER)
    token = sign_in(client, "naveen@company.com")["access_token"]
    user.is_active = False
    db.commit()
    assert client.get("/auth/me", headers=auth(token)).status_code == 401
    assert client.post("/auth/login", json={"email": "naveen@company.com", "password": PASSWORD}).status_code == 401


def test_too_many_attempts_from_one_ip_are_slowed_down(client):
    codes = [client.post("/auth/login", json={"email": f"x{i}@company.com", "password": "x"}).status_code
             for i in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429