let unauthorizedHandler = null;

// App.jsx registers this so an expired or invalid token signs the user out.
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export async function request(path, options = {}) {
  let response;

  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error("Cannot connect to the server. Check that FastAPI is running.");
  }

  const data = await response.json().catch(() => null);

  const sentToken = Boolean(options.headers?.Authorization);

  if (response.status === 401 && sentToken) {
    unauthorizedHandler?.();
    throw new Error("Your session has expired. Please sign in again.");
  }

  if (!response.ok) {
    let message = "The request could not be completed.";

    if (typeof data?.detail === "string") {
      message = data.detail;
    } else if (Array.isArray(data?.detail)) {
      message = data.detail
        .map((item) => {
          const text = item.msg ?? item.message;
          const field = (item.loc ?? item.field ?? [])
            .filter((part) => part !== "body")
            .join(" > ");
          return field ? `${field}: ${text}` : text;
        })
        .filter(Boolean)
        .join(". ");
    }

    const error = new Error(message);
    error.status = response.status; // e.g. 403 = no access, 409 = already exists
    throw error;
  }

  return data;
}

export function login(email, password) {
  return request("/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
}

export function getCurrentUser(token) {
  return request("/auth/me", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

// Works with the temporary password too. Returns a new session { access_token, user }:
// the old token stops working after a password change.
export function changePassword(token, currentPassword, newPassword) {
  return request("/auth/change-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
}

export function createUser(token, userData) {
  return request("/admin/users", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(userData),
  });
}

// ---------- Recruiting module ----------

export function authHeaders(token, json = false) {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    Authorization: `Bearer ${token}`,
  };
}

export function getConsultants(token, { offset = 0, limit = 20, search = "", hotlisted } = {}) {
  const params = new URLSearchParams({ offset, limit });
  if (search) params.set("search", search);
  if (hotlisted !== undefined && hotlisted !== null) params.set("hotlisted", hotlisted);

  return request(`/consultants?${params}`, { headers: authHeaders(token) });
}

export function getConsultant(token, consultantId) {
  return request(`/consultants/${consultantId}`, { headers: authHeaders(token) });
}

export function addConsultant(token, profile) {
  return request("/consultants", {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify(profile),
  });
}

export function updateConsultant(token, consultantId, changes) {
  return request(`/consultants/${consultantId}`, {
    method: "PATCH",
    headers: authHeaders(token, true),
    body: JSON.stringify(changes),
  });
}

export function getHotlist(token, { offset = 0, limit = 20 } = {}) {
  const params = new URLSearchParams({ offset, limit });
  return request(`/hotlist?${params}`, { headers: authHeaders(token) });
}

export function addToHotlist(token, consultantId) {
  return request(`/hotlist/${consultantId}`, {
    method: "PUT",
    headers: authHeaders(token),
  });
}

export function removeFromHotlist(token, consultantId) {
  return request(`/hotlist/${consultantId}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
}

// ---------- Shared lookups ----------

export function getSkills(token) {
  return request("/lookups/skills", { headers: authHeaders(token) });
}

export function addSkill(token, name) {
  return request("/lookups/skills", {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ name }),
  });
}

export function getWorkAuthorizations(token) {
  return request("/lookups/work-authorizations", { headers: authHeaders(token) });
}

export function addWorkAuthorization(token, name) {
  return request("/lookups/work-authorizations", {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ name }),
  });
}

export function getStates(token) {
  return request("/lookups/states", { headers: authHeaders(token) });
}

// ---------- Employees (Super Admin and Manager) ----------

export function getUsers(token) {
  return request("/admin/users", { headers: authHeaders(token) });
}

export function getRecruiters(token) {
  return request("/admin/recruiters", { headers: authHeaders(token) });
}

export function getMarketers(token) {
  return request("/admin/marketers", { headers: authHeaders(token) });
}

// ---------- Consultant documents ----------

export function getDocuments(token, consultantId) {
  return request(`/consultants/${consultantId}/documents`, { headers: authHeaders(token) });
}

export function uploadDocument(token, consultantId, file) {
  const form = new FormData();
  form.append("file", file);
  // No Content-Type header: the browser sets the multipart boundary itself.
  return request(`/consultants/${consultantId}/documents`, {
    method: "POST",
    headers: authHeaders(token),
    body: form,
  });
}