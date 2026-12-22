// All Marketing module APIs (submissions, reports, skills/clients/vendors).
// Every call needs the signed-in user's token. The backend decides what each
// role may see: marketers only ever get their own submissions.

import { authHeaders, request } from "./api";

// Builds "?a=1&b=2", skipping empty values; arrays become repeated keys (status=A&status=B).
function query(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => search.append(key, v));
    else search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

const get = (token, path, params) => request(`/marketing/${path}${query(params)}`, { headers: authHeaders(token) });
const send = (token, method, path, body) =>
  request(`/marketing/${path}`, { method, headers: authHeaders(token, true), body: JSON.stringify(body) });

// ---------- Submissions ----------
export const getSubmissionStatuses = (token) => get(token, "GetSubmissionStatuses");
export const getSubmissionMarketers = (token) => get(token, "GetMarketers"); // managers / super admins only
export const searchHotlist = (token, params) => get(token, "SearchHotlist", params); // { search, offset, limit }
export const addSubmission = (token, body) => send(token, "POST", "AddSubmission", body);
export const getSubmissions = (token, params) => get(token, "GetSubmissions", params);
export const getSubmissionById = (token, id) => get(token, `GetSubmissionById/${id}`);
export const getSubmissionHistory = (token, id) => get(token, `GetSubmissionHistory/${id}`);
export const updateSubmission = (token, id, changes) => send(token, "PATCH", `UpdateSubmission/${id}`, changes);
export const updateSubmissionStatus = (token, id, body) => send(token, "POST", `UpdateSubmissionStatus/${id}`, body);

// ---------- Reports ----------
export const getSubmissionSummary = (token, params) => get(token, "GetSubmissionSummary", params);
export const getMarketerStatistics = (token, params) => get(token, "GetMarketerStatistics", params);
export const getConsultantStatistics = (token, params) => get(token, "GetConsultantStatistics", params);
export const getDailySubmissionStatistics = (token, params) => get(token, "GetDailySubmissionStatistics", params);

// ---------- Skills, Clients, Vendors, Prime Vendors, Implementation Partners ----------
// Each Add returns { id, name, message: "... added successfully" } or a 409 "already exists" error.
export const MARKETING_LISTS = {
  skill: { label: "Skill", plural: "Skills", getPath: "GetSkills", addPath: "AddSkill" },
  client: { label: "Client", plural: "Clients", getPath: "GetClients", addPath: "AddClient" },
  vendor: { label: "Vendor", plural: "Vendors", getPath: "GetVendors", addPath: "AddVendor" },
  primeVendor: { label: "Prime Vendor", plural: "Prime Vendors", getPath: "GetPrimeVendors", addPath: "AddPrimeVendor" },
  implementationPartner: {
    label: "Implementation Partner",
    plural: "Implementation Partners",
    getPath: "GetImplementationPartners",
    addPath: "AddImplementationPartner",
  },
};

export const getListItems = (token, list, params) => get(token, MARKETING_LISTS[list].getPath, params);
export const addListItem = (token, list, name) => send(token, "POST", MARKETING_LISTS[list].addPath, { name });

// Named shortcuts, one per API.
export const getMarketingSkills = (token, params) => getListItems(token, "skill", params);
export const addMarketingSkill = (token, name) => addListItem(token, "skill", name);
export const getClients = (token, params) => getListItems(token, "client", params);
export const addClient = (token, name) => addListItem(token, "client", name);
export const getVendors = (token, params) => getListItems(token, "vendor", params);
export const addVendor = (token, name) => addListItem(token, "vendor", name);
export const getPrimeVendors = (token, params) => getListItems(token, "primeVendor", params);
export const addPrimeVendor = (token, name) => addListItem(token, "primeVendor", name);
export const getImplementationPartners = (token, params) => getListItems(token, "implementationPartner", params);
export const addImplementationPartner = (token, name) => addListItem(token, "implementationPartner", name);