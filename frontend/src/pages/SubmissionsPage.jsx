import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  MenuItem,
  Pagination,
  Select,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ClearIcon from "@mui/icons-material/Clear";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import SearchIcon from "@mui/icons-material/Search";
import TuneIcon from "@mui/icons-material/Tune";

import {
  getSubmissionById,
  getSubmissionMarketers,
  getSubmissions,
  getSubmissionStatuses,
  getSubmissionSummary,
} from "../marketingApi";
import {
  BORDER,
  Card,
  StatusChip,
  TEXT_DARK,
  TEXT_MUTED,
  canUseSubmissions,
  formatDate,
  formatRate,
  isManagement,
} from "../components/marketing/shared";
import SubmissionFormDialog from "../components/marketing/SubmissionFormDialog";
import StatusUpdateDialog from "../components/marketing/StatusUpdateDialog";
import SubmissionDetails from "../components/marketing/SubmissionDetails";
import SubmissionReports from "../components/marketing/SubmissionReports";
import ManageListsDialog from "../components/marketing/ManageListsDialog";

const PAGE_SIZE = 15;

// Status tabs above the table -> GetSubmissions parameters.
const VIEWS = [
  { id: "all", label: "All", params: {} },
  { id: "open", label: "In progress", params: { outcome: "in_progress" } },
  { id: "client", label: "At client", params: { counted: true, outcome: "in_progress" } },
  { id: "approved", label: "Approved", params: { outcome: "approved" } },
  { id: "rejected", label: "Rejected", params: { outcome: "rejected" } },
  { id: "withdrawn", label: "Withdrawn", params: { outcome: "withdrawn" } },
];

const headSx = {
  bgcolor: "#f9fafb",
  fontWeight: 600,
  fontSize: 12,
  color: TEXT_MUTED,
  textTransform: "uppercase",
  letterSpacing: 0.4,
  borderColor: BORDER,
  py: 1.25,
  whiteSpace: "nowrap",
};
const cellSx = { borderColor: BORDER, py: 1.75, fontSize: 14, color: TEXT_DARK };

// "today", "yesterday", "3 days ago", otherwise the date.
function sinceText(value) {
  if (!value) return "";
  const then = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  const days = Math.floor((Date.now() - then.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return formatDate(value);
}

// Shown to anyone without access (e.g. Recruiters) instead of the page.
export function NoAccess({ message }) {
  return (
    <Card sx={{ p: { xs: 4, md: 7 }, textAlign: "center" }}>
      <Box
        sx={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          bgcolor: "#fef3f2",
          color: "#d92d20",
          display: "grid",
          placeItems: "center",
          mx: "auto",
          mb: 2,
        }}
      >
        <LockOutlinedIcon />
      </Box>
      <Typography component="h1" sx={{ fontWeight: 700, fontSize: 20, mb: 1 }}>
        You don&apos;t have access to Submissions
      </Typography>
      <Typography sx={{ color: TEXT_MUTED, maxWidth: 460, mx: "auto" }}>
        {message ||
          "Submissions are available to Bench Sales Marketers, Managers and Super Admins. If you need access, ask a Super Admin to update your role."}
      </Typography>
    </Card>
  );
}

function Stat({ label, value, hint }) {
  return (
    <Box sx={{ flex: 1, minWidth: 150, px: 2.5, py: 2 }}>
      <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>{label}</Typography>
      <Typography sx={{ fontSize: 26, fontWeight: 700, color: TEXT_DARK, lineHeight: 1.35 }}>{value ?? "–"}</Typography>
      <Typography sx={{ fontSize: 12.5, color: "#98a2b3" }}>{hint}</Typography>
    </Box>
  );
}

export default function SubmissionsPage({ session }) {
  const token = session.token;
  const management = isManagement(session);
  const allowed = canUseSubmissions(session);

  const [denied, setDenied] = useState(allowed ? "" : "no-role");
  const [tab, setTab] = useState("list");
  const [marketers, setMarketers] = useState([]);
  const [marketerId, setMarketerId] = useState(""); // management only; "" = everyone
  const [statuses, setStatuses] = useState([]);
  const [summary, setSummary] = useState(null);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState("all");
  const [counts, setCounts] = useState({});
  const [page, setPage] = useState(1);

  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [toast, setToast] = useState("");
  const [detailsId, setDetailsId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [listsOpen, setListsOpen] = useState(false);

  // A 403 from any call shows the no-access panel.
  const handleError = useCallback((err, setter) => {
    if (err.status === 403) setDenied(err.message);
    else setter(err.message);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    getSubmissionStatuses(token)
      .then(setStatuses)
      .catch((err) => handleError(err, setError));
    if (management) {
      getSubmissionMarketers(token)
        .then(setMarketers)
        .catch((err) => handleError(err, setError));
    }
  }, [token, allowed, management, handleError]);

  useEffect(() => {
    if (!allowed) return undefined;
    let active = true;
    getSubmissionSummary(token, { marketer_id: marketerId || undefined })
      .then((result) => active && setSummary(result))
      .catch((err) => active && handleError(err, setError));
    return () => {
      active = false;
    };
  }, [token, allowed, marketerId, reloadKey, handleError]);

  // Search after typing stops.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return undefined;
    const timer = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  // Number shown on each status tab.
  useEffect(() => {
    if (!allowed || tab !== "list") return undefined;
    let active = true;
    Promise.all(
      VIEWS.map((v) =>
        getSubmissions(token, { limit: 1, search, marketer_id: marketerId || undefined, ...v.params })
          .then((r) => [v.id, r.total])
          .catch(() => [v.id, undefined]),
      ),
    ).then((pairs) => active && setCounts(Object.fromEntries(pairs)));
    return () => {
      active = false;
    };
  }, [token, allowed, tab, search, marketerId, reloadKey]);

  useEffect(() => {
    if (!allowed || tab !== "list") return undefined;
    let active = true;
    setLoading(true);
    setError("");
    getSubmissions(token, {
      offset: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
      search,
      sort: "recently_updated",
      marketer_id: marketerId || undefined,
      ...VIEWS.find((v) => v.id === view).params,
    })
      .then((result) => active && setData(result))
      .catch((err) => {
        if (!active) return;
        setData({ items: [], total: 0 });
        handleError(err, setError);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, allowed, tab, page, search, view, marketerId, reloadKey, handleError]);

  const refresh = () => setReloadKey((k) => k + 1);

  async function openEdit(submission) {
    try {
      const full = submission.history ? submission : await getSubmissionById(token, submission.submission_id);
      setEditing(full);
      setFormOpen(true);
    } catch (err) {
      handleError(err, setError);
    }
  }

  function saved(message) {
    setFormOpen(false);
    setEditing(null);
    setStatusTarget(null);
    setToast(message);
    refresh();
  }

  if (denied) {
    return <NoAccess message={denied === "no-role" ? "" : denied} />;
  }

  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
  const from = data.total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = (page - 1) * PAGE_SIZE + data.items.length;
  const inProgress = summary ? Object.values(summary.open_pipeline).reduce((a, b) => a + b, 0) : null;
  const columns = management ? 6 : 5;

  return (
    <Box>
      {/* ---------- Header ---------- */}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 2.5, alignItems: { sm: "center" } }}>
        <Box sx={{ flex: 1 }}>
          <Typography component="h1" sx={{ fontSize: 24, fontWeight: 700, color: TEXT_DARK }}>
            {management ? "Submissions" : "My submissions"}
          </Typography>
          <Typography sx={{ color: TEXT_MUTED, fontSize: 14 }}>
            {management ? "Track every consultant profile sent to vendors and clients." : "Track the profiles you have sent to vendors and clients."}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
          {management && (
            <Select
              size="small"
              value={marketerId}
              displayEmpty
              onChange={(e) => {
                setMarketerId(e.target.value);
                setPage(1);
              }}
              inputProps={{ "aria-label": "Marketer" }}
              sx={{ minWidth: 190, bgcolor: "#fff" }}
            >
              <MenuItem value="">All marketers</MenuItem>
              {marketers.map((m) => (
                <MenuItem key={m.id} value={m.id}>
                  {m.name}
                </MenuItem>
              ))}
            </Select>
          )}
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            sx={{ whiteSpace: "nowrap" }}
          >
            Add submission
          </Button>
        </Stack>
      </Stack>

      {/* ---------- Page tabs ---------- */}
      <Stack direction="row" sx={{ borderBottom: `1px solid ${BORDER}`, mb: 2.5, alignItems: "center" }}>
        <Tabs
          value={tab}
          onChange={(_e, v) => setTab(v)}
          sx={{ flex: 1, minHeight: 44, "& .MuiTab-root": { minHeight: 44, textTransform: "none", fontWeight: 600, fontSize: 14.5, px: 0, mr: 3, minWidth: 0 } }}
        >
          <Tab value="list" label="Submissions" />
          <Tab value="reports" label="Reports" />
        </Tabs>
        <Button size="small" startIcon={<TuneIcon fontSize="small" />} onClick={() => setListsOpen(true)} sx={{ textTransform: "none", color: TEXT_MUTED }}>
          Skills, clients &amp; vendors
        </Button>
      </Stack>

      {tab === "reports" && <SubmissionReports session={session} management={management} marketerId={marketerId} />}

      {tab === "list" && (
        <>
          {/* ---------- Key numbers ---------- */}
          <Card sx={{ mb: 2.5, display: "flex", flexWrap: "wrap", "& > *:not(:last-child)": { borderRight: { md: `1px solid ${BORDER}` } } }}>
            <Stat label="Reached client this week" value={summary?.counts.this_week.client_submissions} hint="counted submissions" />
            <Stat label="Reached client this month" value={summary?.counts.this_month.client_submissions} hint="counted submissions" />
            <Stat label="Sent to vendors this month" value={summary?.counts.this_month.profiles_sent} hint="profiles sent" />
            <Stat label="In progress" value={inProgress} hint="waiting on a reply" />
          </Card>

          {/* ---------- Table ---------- */}
          <Card>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={1.5}
              sx={{ px: 2, pt: 1, borderBottom: `1px solid ${BORDER}`, alignItems: { md: "center" } }}
            >
              <Tabs
                value={view}
                onChange={(_e, v) => {
                  setView(v);
                  setPage(1);
                }}
                variant="scrollable"
                scrollButtons={false}
                sx={{ flex: 1, minHeight: 44, "& .MuiTab-root": { minHeight: 44, textTransform: "none", fontSize: 14, fontWeight: 600, minWidth: 0, px: 1.5 } }}
              >
                {VIEWS.map((v) => (
                  <Tab
                    key={v.id}
                    value={v.id}
                    label={
                      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                        <span>{v.label}</span>
                        {counts[v.id] !== undefined && (
                          <Box
                            component="span"
                            sx={{ fontSize: 12, px: 0.75, borderRadius: "10px", bgcolor: view === v.id ? "#eff6ff" : "#f2f4f7", color: view === v.id ? "#1d4ed8" : TEXT_MUTED }}
                          >
                            {counts[v.id]}
                          </Box>
                        )}
                      </Stack>
                    }
                  />
                ))}
              </Tabs>
              <TextField
                size="small"
                placeholder="Search consultant, client or vendor"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                sx={{ width: { md: 300 }, pb: { xs: 1.5, md: 0 } }}
                slotProps={{
                  htmlInput: { "aria-label": "Search submissions" },
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <SearchIcon fontSize="small" />
                      </InputAdornment>
                    ),
                    endAdornment: searchInput && (
                      <InputAdornment position="end">
                        <IconButton size="small" aria-label="Clear search" onClick={() => setSearchInput("")}>
                          <ClearIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            </Stack>

            {error && <Alert severity="error" sx={{ m: 2 }}>{error}</Alert>}

            <TableContainer sx={{ opacity: loading && data.items.length ? 0.6 : 1 }}>
              <Table sx={{ minWidth: 820 }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={headSx}>Consultant</TableCell>
                    <TableCell sx={headSx}>Client</TableCell>
                    {management && <TableCell sx={headSx}>Marketer</TableCell>}
                    <TableCell sx={headSx}>Status</TableCell>
                    <TableCell sx={headSx}>Last update</TableCell>
                    <TableCell sx={headSx} align="right" />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {loading && !data.items.length && (
                    <TableRow>
                      <TableCell colSpan={columns} align="center" sx={{ py: 6, borderColor: BORDER }}>
                        <CircularProgress size={28} />
                      </TableCell>
                    </TableRow>
                  )}
                  {!loading && !data.items.length && !error && (
                    <TableRow>
                      <TableCell colSpan={columns} align="center" sx={{ py: 7, borderColor: BORDER }}>
                        <Typography sx={{ fontWeight: 600, mb: 0.5 }}>
                          {search || view !== "all" ? "Nothing here" : "No submissions yet"}
                        </Typography>
                        <Typography sx={{ color: TEXT_MUTED, fontSize: 14 }}>
                          {search || view !== "all"
                            ? "Try another tab or clear the search."
                            : "Click “Add submission” when you send a profile to a vendor."}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {data.items.map((s) => (
                    <TableRow key={s.submission_id} hover onClick={() => setDetailsId(s.submission_id)} sx={{ cursor: "pointer" }}>
                      <TableCell sx={cellSx}>
                        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{s.consultant.name}</Typography>
                        <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>
                          {s.skill?.name}
                          {s.rate ? ` · ${formatRate(s.rate)}` : ""}
                        </Typography>
                      </TableCell>
                      <TableCell sx={cellSx}>
                        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{s.client?.name}</Typography>
                        <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>via {s.vendor?.name}</Typography>
                      </TableCell>
                      {management && <TableCell sx={{ ...cellSx, whiteSpace: "nowrap" }}>{s.marketer.name}</TableCell>}
                      <TableCell sx={cellSx}>
                        <StatusChip status={s.status} outcome={s.outcome} />
                        {s.rejection_reason && (
                          <Typography noWrap title={s.rejection_reason} sx={{ fontSize: 12.5, color: TEXT_MUTED, maxWidth: 200, mt: 0.5 }}>
                            {s.rejection_reason}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ ...cellSx, whiteSpace: "nowrap", color: TEXT_MUTED }}>{sinceText(s.updated_at)}</TableCell>
                      <TableCell sx={cellSx} align="right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="small"
                          variant="outlined"
                          aria-label={`Update status of submission ${s.submission_id}`}
                          onClick={() => setStatusTarget(s)}
                          sx={{ textTransform: "none", whiteSpace: "nowrap" }}
                        >
                          Update
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            {data.total > 0 && (
              <Stack direction="row" sx={{ px: 2, py: 1.5, borderTop: `1px solid ${BORDER}`, alignItems: "center" }}>
                <Typography sx={{ flex: 1, fontSize: 13.5, color: TEXT_MUTED }}>
                  Showing {from}–{to} of {data.total}
                </Typography>
                {pages > 1 && (
                  <Pagination count={pages} page={Math.min(page, pages)} onChange={(_e, p) => setPage(p)} shape="rounded" color="primary" size="small" />
                )}
              </Stack>
            )}
          </Card>
          <Typography sx={{ fontSize: 12.5, color: "#98a2b3", mt: 1.5 }}>
            Click a row to see the full chain, history and edit options.
          </Typography>
        </>
      )}

      <SubmissionDetails
        open={Boolean(detailsId)}
        session={session}
        submissionId={detailsId}
        reloadKey={reloadKey}
        showMarketer={management}
        onClose={() => setDetailsId(null)}
        onEdit={(s) => openEdit(s)}
        onUpdateStatus={(s) => setStatusTarget(s)}
      />

      {formOpen && (
        <SubmissionFormDialog
          open={formOpen}
          session={session}
          submission={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
          onSaved={(_result, message) => saved(message)}
          onNotice={setToast}
        />
      )}

      {statusTarget && (
        <StatusUpdateDialog
          open={Boolean(statusTarget)}
          session={session}
          submission={statusTarget}
          statuses={statuses}
          onClose={() => setStatusTarget(null)}
          onSaved={(_result, message) => saved(message)}
          onNotice={setToast}
        />
      )}

      <ManageListsDialog open={listsOpen} session={session} onClose={() => setListsOpen(false)} />

      <Snackbar open={Boolean(toast)} autoHideDuration={4000} onClose={() => setToast("")} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="success" variant="filled" onClose={() => setToast("")} sx={{ width: "100%" }}>
          {toast}
        </Alert>
      </Snackbar>
    </Box>
  );
}