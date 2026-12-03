import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  InputAdornment,
  MenuItem,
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
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import ClearIcon from "@mui/icons-material/Clear";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import PeopleOutlinedIcon from "@mui/icons-material/PeopleOutlined";
import SearchIcon from "@mui/icons-material/Search";
import StarIcon from "@mui/icons-material/Star";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";

import {
  addToHotlist,
  getConsultant,
  getConsultants,
  getHotlist,
  getSkills,
  getStates,
  getWorkAuthorizations,
  removeFromHotlist,
} from "../api";
import ConsultantDetails, { parseApiDateTime } from "../components/ConsultantDetails";
import ConsultantFormDrawer from "../components/ConsultantFormDrawer";

const RECRUITING_ROLES = ["Super Admin", "Manager", "Recruiter"];
const PAGE_SIZES = [10, 25, 50];
const BORDER = "#e2e8f0";
const TEXT_DARK = "#101828";
const TEXT_MUTED = "#667085";

const headCellSx = {
  bgcolor: "#f9fafb",
  fontWeight: 600,
  fontSize: 12.5,
  color: TEXT_MUTED,
  whiteSpace: "nowrap",
  borderColor: BORDER,
  py: 1.25,
};
const cellSx = { fontSize: 14, color: TEXT_DARK, borderColor: BORDER, py: 1.25 };

const initials = (c) => `${c.first_name?.[0] ?? ""}${c.last_name?.[0] ?? ""}`.toUpperCase();

export default function RecruitingPage({ session }) {
  const token = session.token;
  const canRecruit = session.user.roles.some((r) => RECRUITING_ROLES.includes(r));

  // Marketers only see the hotlist (read-only).
  const [view, setView] = useState(canRecruit ? "all" : "hotlist");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  const [rows, setRows] = useState([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [listKey, setListKey] = useState(0);

  const [lookups, setLookups] = useState({ skills: [], workAuthorizations: [], states: [] });

  const [detailsId, setDetailsId] = useState(null);
  const [detailsKey, setDetailsKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    Promise.all([getSkills(token), getWorkAuthorizations(token), getStates(token)])
      .then(([skills, workAuthorizations, states]) => setLookups({ skills, workAuthorizations, states }))
      .catch((err) => setError(`Could not load dropdown lists: ${err.message}`));
  }, [token]);

  // Search after the user stops typing. Go back to page 1 only when the search really changed.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return undefined;
    const timer = setTimeout(() => {
      setSearch(next);
      setPage(0);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput, search]);

  useEffect(() => {
    let active = true;
    const offset = page * pageSize;
    // Ask for one extra row: if it comes back, there is a next page.
    const limit = pageSize + 1;
    setLoading(true);
    setError("");

    const load = !canRecruit
      ? getHotlist(token, { offset, limit })
      : getConsultants(token, { offset, limit, search, hotlisted: view === "hotlist" ? true : undefined });

    load
      .then((data) => {
        if (!active) return;
        setRows(data.slice(0, pageSize));
        setHasNextPage(data.length > pageSize);
      })
      .catch((err) => {
        if (!active) return;
        setRows([]);
        setHasNextPage(false);
        setError(err.message);
      })
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, [token, view, search, page, pageSize, listKey, canRecruit]);

  const refresh = useCallback(() => {
    setListKey((k) => k + 1);
    setDetailsKey((k) => k + 1);
  }, []);

  async function toggleHotlist(consultant) {
    setBusyId(consultant.consultant_id);
    try {
      if (consultant.is_hotlisted) {
        await removeFromHotlist(token, consultant.consultant_id);
        setToast(`${consultant.first_name} removed from hotlist`);
      } else {
        await addToHotlist(token, consultant.consultant_id);
        setToast(`${consultant.first_name} added to hotlist`);
      }
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function openAdd() {
    setEditing(null);
    setFormOpen(true);
  }

  async function openEdit(consultant) {
    try {
      // Edit needs the full profile, not just the list row.
      const full = consultant.skill_id !== undefined ? consultant : await getConsultant(token, consultant.consultant_id);
      setDetailsId(null);
      setEditing(full);
      setFormOpen(true);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleSaved(result) {
    setFormOpen(false);
    setEditing(null);
    setSuccess(result);
    refresh();
  }

  const from = rows.length ? page * pageSize + 1 : 0;
  const to = page * pageSize + rows.length;
  const columnCount = canRecruit ? 6 : 5;

  return (
    <Box>
      {/* Page header */}
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ mb: 2.5, alignItems: { xs: "stretch", sm: "center" }, justifyContent: "space-between" }}
      >
        <Box>
          <Typography component="h1" sx={{ fontSize: 24, fontWeight: 700, color: TEXT_DARK }}>
            {canRecruit ? "Consultants" : "Hotlist"}
          </Typography>
          <Typography sx={{ fontSize: 14, color: TEXT_MUTED }}>
            {canRecruit
              ? "Add, review and update consultants, and manage the hotlist."
              : "Consultants ready to be marketed."}
          </Typography>
        </Box>
        {canRecruit && (
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd} sx={{ px: 2.5, py: 1, flexShrink: 0 }}>
            Add consultant
          </Button>
        )}
      </Stack>

      <Box sx={{ bgcolor: "#fff", border: `1px solid ${BORDER}`, borderRadius: "8px", overflow: "hidden" }}>
        {/* Toolbar: view tabs + search */}
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={{ xs: 1.5, md: 2 }}
          sx={{ px: 2, pt: { xs: 1, md: 0 }, pb: { xs: 1.5, md: 0 }, borderBottom: `1px solid ${BORDER}`, alignItems: { md: "center" } }}
        >
          {canRecruit ? (
            <Tabs
              value={view}
              onChange={(_e, value) => {
                setView(value);
                setPage(0);
              }}
              sx={{
                flex: 1,
                minHeight: 56,
                "& .MuiTab-root": { minHeight: 56, textTransform: "none", fontWeight: 600, fontSize: 14, color: "#475467", px: 1.5, minWidth: 0 },
                "& .MuiTab-root.Mui-selected": { color: "primary.main" },
              }}
            >
              <Tab value="all" label="All consultants" disableRipple />
              <Tab
                value="hotlist"
                disableRipple
                label={
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                    <StarIcon sx={{ fontSize: 16, color: "warning.main" }} />
                    <span>Hotlist</span>
                  </Stack>
                }
              />
            </Tabs>
          ) : (
            <Box sx={{ flex: 1, minHeight: 56 }} />
          )}

          {canRecruit && (
            <TextField
              size="small"
              placeholder="Search by name or email"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              sx={{
                width: { xs: "100%", md: 320 },
                "& .MuiOutlinedInput-root": { borderRadius: "6px", bgcolor: "#fff", fontSize: 14 },
                "& fieldset": { borderColor: "#d0d5dd" },
              }}
              slotProps={{
                htmlInput: { maxLength: 254, "aria-label": "Search consultants" },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" sx={{ color: TEXT_MUTED }} />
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
          )}
        </Stack>

        {error && (
          <Alert severity="error" sx={{ m: 2 }} onClose={() => setError("")}>
            {error}
          </Alert>
        )}

        {/* Table */}
        <TableContainer>
          <Table sx={{ minWidth: 760 }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ ...headCellSx, width: 80 }}>ID</TableCell>
                <TableCell sx={headCellSx}>Consultant</TableCell>
                <TableCell sx={headCellSx}>Phone</TableCell>
                <TableCell sx={headCellSx}>Status</TableCell>
                <TableCell sx={headCellSx}>Added on</TableCell>
                {canRecruit && <TableCell sx={{ ...headCellSx, width: 140 }} align="right">Actions</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={columnCount} align="center" sx={{ py: 8, borderColor: BORDER }}>
                    <CircularProgress size={28} />
                  </TableCell>
                </TableRow>
              )}

              {!loading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columnCount} sx={{ py: 8, borderColor: BORDER }}>
                    <Box sx={{ textAlign: "center" }}>
                      <Box sx={{ width: 48, height: 48, borderRadius: "50%", bgcolor: "#f2f4f7", color: TEXT_MUTED, display: "grid", placeItems: "center", mx: "auto", mb: 1.5 }}>
                        <PeopleOutlinedIcon />
                      </Box>
                      <Typography sx={{ fontWeight: 600, color: TEXT_DARK }}>
                        {search ? "No matching consultants" : view === "hotlist" || !canRecruit ? "The hotlist is empty" : "No consultants yet"}
                      </Typography>
                      <Typography sx={{ fontSize: 13.5, color: TEXT_MUTED }}>
                        {search
                          ? "Try a different name or email."
                          : view === "hotlist" || !canRecruit
                            ? "Use the star on a consultant to add them here."
                            : "Click “Add consultant” to create the first one."}
                      </Typography>
                    </Box>
                  </TableCell>
                </TableRow>
              )}

              {!loading &&
                rows.map((c) => (
                  <TableRow
                    key={c.consultant_id}
                    hover
                    onClick={() => canRecruit && setDetailsId(c.consultant_id)}
                    sx={{ cursor: canRecruit ? "pointer" : "default", "&:last-child td": { borderBottom: 0 } }}
                  >
                    <TableCell sx={{ ...cellSx, color: TEXT_MUTED }}>{c.consultant_id}</TableCell>
                    <TableCell sx={cellSx}>
                      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: "50%",
                            flexShrink: 0,
                            bgcolor: "#eff6ff",
                            color: "primary.main",
                            fontWeight: 700,
                            fontSize: 13,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          {initials(c)}
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography noWrap sx={{ fontWeight: 600, fontSize: 14, color: TEXT_DARK }}>
                            {c.first_name} {c.last_name}
                          </Typography>
                          <Typography noWrap sx={{ fontSize: 13, color: TEXT_MUTED }}>{c.email}</Typography>
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell sx={cellSx}>{c.primary_contact_number}</TableCell>
                    <TableCell sx={cellSx}>
                      {c.is_hotlisted ? (
                        <Chip size="small" icon={<StarIcon />} label="Hotlisted" color="warning" variant="outlined" />
                      ) : (
                        <Chip size="small" label="Available" color="success" variant="outlined" />
                      )}
                    </TableCell>
                    <TableCell sx={{ ...cellSx, color: TEXT_MUTED, whiteSpace: "nowrap" }}>
                      {c.created_at ? parseApiDateTime(c.created_at).toLocaleDateString() : "—"}
                    </TableCell>
                    {canRecruit && (
                      <TableCell sx={cellSx} align="right" onClick={(e) => e.stopPropagation()}>
                        <Stack direction="row" spacing={0.25} sx={{ justifyContent: "flex-end" }}>
                          <Tooltip title="View">
                            <IconButton size="small" aria-label={`View ${c.first_name} ${c.last_name}`}
                              onClick={() => setDetailsId(c.consultant_id)}>
                              <VisibilityOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Edit">
                            <IconButton size="small" aria-label={`Edit ${c.first_name} ${c.last_name}`}
                              onClick={() => openEdit(c)}>
                              <EditOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={c.is_hotlisted ? "Remove from hotlist" : "Add to hotlist"}>
                            <span>
                              <IconButton
                                size="small"
                                aria-label={`${c.is_hotlisted ? "Remove" : "Add"} ${c.first_name} ${c.is_hotlisted ? "from" : "to"} hotlist`}
                                disabled={busyId === c.consultant_id}
                                onClick={() => toggleHotlist(c)}
                              >
                                {c.is_hotlisted ? (
                                  <StarIcon fontSize="small" sx={{ color: "warning.main" }} />
                                ) : (
                                  <StarBorderIcon fontSize="small" />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Pagination */}
        <Stack
          direction="row"
          spacing={2}
          sx={{ px: 2, py: 1.25, borderTop: `1px solid ${BORDER}`, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", rowGap: 1 }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Typography sx={{ fontSize: 13.5, color: TEXT_MUTED }} id="rows-per-page-label">
              Rows per page
            </Typography>
            <Select
              size="small"
              value={pageSize}
              onChange={(e) => {
                setPageSize(e.target.value);
                setPage(0);
              }}
              SelectDisplayProps={{ "aria-labelledby": "rows-per-page-label" }}
              sx={{ fontSize: 13.5, borderRadius: "6px", "& .MuiSelect-select": { py: 0.6 }, "& fieldset": { borderColor: "#d0d5dd" } }}
            >
              {PAGE_SIZES.map((size) => (
                <MenuItem key={size} value={size}>{size}</MenuItem>
              ))}
            </Select>
          </Stack>

          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <Typography sx={{ fontSize: 13.5, color: TEXT_MUTED }}>
              {rows.length ? `${from}–${to}` : "0"} · Page {page + 1}
            </Typography>
            <Stack direction="row" spacing={0.5}>
              <Tooltip title="Previous page">
                <span>
                  <IconButton
                    size="small"
                    aria-label="Previous page"
                    disabled={page === 0 || loading}
                    onClick={() => setPage((p) => p - 1)}
                    sx={{ border: `1px solid ${BORDER}`, borderRadius: "6px" }}
                  >
                    <ChevronLeftIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Next page">
                <span>
                  <IconButton
                    size="small"
                    aria-label="Next page"
                    disabled={!hasNextPage || loading}
                    onClick={() => setPage((p) => p + 1)}
                    sx={{ border: `1px solid ${BORDER}`, borderRadius: "6px" }}
                  >
                    <ChevronRightIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
          </Stack>
        </Stack>
      </Box>

      <ConsultantDetails
        open={detailsId !== null}
        token={token}
        consultantId={detailsId}
        lookups={lookups}
        canEdit={canRecruit}
        reloadKey={detailsKey}
        onEdit={openEdit}
        onToggleHotlist={toggleHotlist}
        onClose={() => setDetailsId(null)}
      />

      <ConsultantFormDrawer
        open={formOpen}
        token={token}
        consultant={editing}
        lookups={lookups}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      {/* Success popup */}
      <Dialog open={Boolean(success)} onClose={() => setSuccess(null)} maxWidth="xs" fullWidth>
        <DialogContent sx={{ textAlign: "center", pt: 4 }}>
          <CheckCircleIcon color="success" sx={{ fontSize: 64 }} />
          <Typography variant="h6" sx={{ fontWeight: 700, mt: 1 }}>
            {success?.isEdit ? "Consultant updated successfully" : "Consultant added successfully"}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {success?.name} · Consultant ID {success?.consultantId}
          </Typography>
          {success?.failedDocuments?.length > 0 && (
            <Alert severity="warning" sx={{ mt: 2, textAlign: "left" }}>
              Some documents were not uploaded. Add them again from the Documents section:
              <br />
              {success.failedDocuments.join("; ")}
            </Alert>
          )}
        </DialogContent>
        <DialogActions sx={{ justifyContent: "center", pb: 3, gap: 1 }}>
          <Button
            variant="outlined"
            onClick={() => {
              setDetailsId(success.consultantId);
              setSuccess(null);
            }}
          >
            View consultant
          </Button>
          <Button variant="contained" onClick={() => setSuccess(null)}>Done</Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={3000}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}