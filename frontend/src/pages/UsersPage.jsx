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
  DialogTitle,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import PersonAddOutlinedIcon from "@mui/icons-material/PersonAddOutlined";

import { createUser, getConsultants, getUsers } from "../api";


const roleChipColor = {
  "Super Admin": "secondary",
  Manager: "primary",
  Recruiter: "success",
  "Bench Sales Marketer": "warning",
};

const roleLabel = (role) => (role === "Bench Sales Marketer" ? "Marketer" : role);

const emptyForm = { first_name: "", last_name: "", phone_number: "", email: "", role: "" };

function CountCard({ label, value }) {
  return (
    <Paper variant="outlined" sx={{ p: 2, borderColor: "#e2e8f0" }}>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 700 }}>
        {value ?? "—"}
      </Typography>
    </Paper>
  );
}

function formatDateTime(value) {
  if (!value) return "Never";
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function StatusText({ user }) {
  if (!user.is_active) return <Typography variant="body2" color="text.secondary">Inactive</Typography>;
  if (user.must_change_password)
    return (
      <Typography variant="body2" sx={{ color: "warning.dark" }} title="Has not signed in and set a password yet">
        Invited
      </Typography>
    );
  return <Typography variant="body2" sx={{ color: "success.main" }}>Active</Typography>;
}

function CreateUserDialog({ open, token, roleOptions, onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(emptyForm);
      setError("");
    }
  }, [open]);

  const update = (event) =>
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

   async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    const payload = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      phone_number: form.phone_number.trim(),
      email: form.email.trim(),
      role: form.role,
    };
    if (!payload.first_name || !payload.last_name) {
      setError("Enter the employee's first and last name.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const user = await createUser(token, payload);
      onCreated(user, roleLabel(form.role));
    } catch (err) {
      setError(err.message || "Could not create the account.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="xs">
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle>Onboard employee</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField autoFocus required fullWidth name="first_name" label="First name"
                value={form.first_name} onChange={update} disabled={busy}
                slotProps={{ htmlInput: { maxLength: 75 } }} />
              <TextField required fullWidth name="last_name" label="Last name"
                value={form.last_name} onChange={update} disabled={busy}
                slotProps={{ htmlInput: { maxLength: 75 } }} />
            </Stack>
            <TextField required name="phone_number" label="Phone number" type="tel"
              value={form.phone_number} onChange={update} disabled={busy}
              placeholder="+1 202 555 0147"
              slotProps={{ htmlInput: { pattern: "\\+?[0-9 \\(\\)\\-]{7,20}", maxLength: 20 } }} />
            <TextField required name="email" label="Work email" type="email"
              value={form.email} onChange={update} disabled={busy}
              helperText="This is their login. A temporary password is emailed here; they must change it at first sign-in."
              slotProps={{ htmlInput: { maxLength: 254 } }} />
            <TextField select required name="role" label="Role"
              value={form.role} onChange={update} disabled={busy}>
              {roleOptions.map(({ label, value }) => (
                <MenuItem key={value} value={value}>{label}</MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy || !form.role}>
            {busy ? "Creating and emailing…" : "Onboard and email"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export default function UsersPage({ session }) {
  const token = session.token;
  // Roles this user may give (Super Admin: all three; Manager: Recruiter and Marketer).
  const roleOptions = (session.user.onboard_roles ?? []).map((value) => ({ value, label: roleLabel(value) }));

  const [users, setUsers] = useState([]);
  const [consultantCount, setConsultantCount] = useState(null);
  const [filter, setFilter] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const loadUsers = useCallback(async () => {
    setError("");
    try {
      setUsers(await getUsers(token));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadUsers();
    // The consultants API pages at 100, so show "100+" beyond that.
    getConsultants(token, { limit: 100 })
      .then((rows) => setConsultantCount(rows.length === 100 ? "100+" : rows.length))
      .catch(() => setConsultantCount(null));
  }, [loadUsers, token]);

  // Counts include active users only.
  const count = (role) => users.filter((u) => u.is_active && u.roles.includes(role)).length;
  const visible = filter === "All" ? users : users.filter((u) => u.roles.includes(filter));

  return (
    <Box>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        sx={{ mb: 3, justifyContent: "space-between", alignItems: { xs: "stretch", sm: "center" } }}
      >
        <Typography component="h1" variant="h4" sx={{ fontWeight: 700 }}>
          Employees
        </Typography>
        {roleOptions.length > 0 && (
          <Button variant="contained" startIcon={<PersonAddOutlinedIcon />} onClick={() => setCreateOpen(true)}>
            Onboard employee
          </Button>
        )}
      </Stack>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          mb: 3,
          gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
        }}
      >
        <CountCard label="Managers" value={loading ? null : count("Manager")} />
        <CountCard label="Recruiters" value={loading ? null : count("Recruiter")} />
        <CountCard label="Marketers" value={loading ? null : count("Bench Sales Marketer")} />
        <CountCard label="Consultants" value={consultantCount} />
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
          {error}
        </Alert>
      )}

      <Paper variant="outlined" sx={{ borderColor: "#e2e8f0" }}>
        <Stack direction="row" spacing={1} sx={{ p: 2, flexWrap: "wrap", rowGap: 1 }}>
          {["All", "Manager", "Recruiter", "Bench Sales Marketer"].map((role) => (
            <Chip
              key={role}
              label={role === "All" ? "All" : `${roleLabel(role)}s`}
              color={filter === role ? "primary" : "default"}
              variant={filter === role ? "filled" : "outlined"}
              onClick={() => setFilter(role)}
            />
          ))}
        </Stack>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Phone</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Last sign-in</TableCell>
                <TableCell>Added by</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                    <CircularProgress size={28} />
                  </TableCell>
                </TableRow>
              )}

              {!loading && visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5, color: "text.secondary" }}>
                    No employees in this group yet.
                  </TableCell>
                </TableRow>
              )}

              {!loading &&
                visible.map((user) => (
                  <TableRow key={user.user_id} hover>
                    <TableCell>{user.full_name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>{user.phone_number || "—"}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5}>
                        {user.roles.map((role) => (
                          <Chip key={role} size="small" variant="outlined"
                            color={roleChipColor[role] ?? "default"} label={roleLabel(role)} />
                        ))}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <StatusText user={user} />
                    </TableCell>
                    <TableCell sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>{formatDateTime(user.last_login_at)}</TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>{user.created_by || "—"}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <CreateUserDialog
        open={createOpen}
        token={token}
        roleOptions={roleOptions}
        onClose={() => setCreateOpen(false)}
        onCreated={(user, label) => {
          setCreateOpen(false);
          setToast(`${user.full_name} was onboarded as ${label}. A temporary password was emailed to ${user.email}`);
          loadUsers();
        }}
      />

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