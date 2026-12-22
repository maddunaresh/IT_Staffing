import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

import { addSubmission, getSubmissionMarketers, updateSubmission } from "../../marketingApi";
import { BORDER, ConsultantPicker, ListPicker, TEXT_MUTED, isManagement, todayIso } from "./shared";

const empty = {
  consultant: null,
  marketer_id: "",
  skill_id: null,
  rate: "",
  vendor_id: null,
  prime_vendor_id: null,
  implementation_partner_id: null,
  client_id: null,
  submitted_on: "",
  notes: "",
};

function Section({ title, hint, children }) {
  return (
    <Box sx={{ "& + &": { borderTop: `1px solid ${BORDER}`, pt: 2.5, mt: 2.5 } }}>
      <Typography sx={{ fontWeight: 700, fontSize: 15 }}>{title}</Typography>
      {hint && <Typography sx={{ fontSize: 13, color: TEXT_MUTED, mb: 1.5 }}>{hint}</Typography>}
      <Box
        sx={{
          display: "grid",
          gap: 2,
          mt: hint ? 0 : 1.5,
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

// Add a new submission, or edit one (submission = the object from GetSubmissionById).
export default function SubmissionFormDialog({ open, session, submission, onClose, onSaved, onNotice }) {
  const token = session.token;
  const isEdit = Boolean(submission);
  const management = isManagement(session);

  const [form, setForm] = useState(empty);
  const [marketers, setMarketers] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setTouched(false);
    if (submission) {
      setForm({
        consultant: null,
        marketer_id: submission.marketer.id,
        skill_id: submission.skill?.id ?? null,
        rate: submission.rate != null ? String(submission.rate) : "",
        vendor_id: submission.vendor?.id ?? null,
        prime_vendor_id: submission.prime_vendor?.id ?? null,
        implementation_partner_id: submission.implementation_partner?.id ?? null,
        client_id: submission.client?.id ?? null,
        submitted_on: submission.submitted_on,
        notes: submission.notes ?? "",
      });
    } else {
      setForm({ ...empty, submitted_on: todayIso() });
    }
  }, [open, submission]);

  useEffect(() => {
    if (open && management && !isEdit) {
      getSubmissionMarketers(token).then(setMarketers).catch(() => setMarketers([]));
    }
  }, [open, management, isEdit, token]);

  const set = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));

  const missing = {
    consultant: !isEdit && !form.consultant,
    skill_id: !form.skill_id,
    vendor_id: !form.vendor_id,
    client_id: !form.client_id,
    submitted_on: !form.submitted_on,
  };

  async function save(event) {
    event.preventDefault();
    setTouched(true);
    if (Object.values(missing).some(Boolean)) {
      setError("Fill in the required fields marked *.");
      return;
    }
    const payload = {
      skill_id: form.skill_id,
      rate: form.rate === "" ? null : Number(form.rate),
      vendor_id: form.vendor_id,
      prime_vendor_id: form.prime_vendor_id,
      implementation_partner_id: form.implementation_partner_id,
      client_id: form.client_id,
      submitted_on: form.submitted_on,
      notes: form.notes.trim() || null,
    };

    setSaving(true);
    setError("");
    try {
      let result;
      if (isEdit) {
        // Send only what changed.
        const before = {
          skill_id: submission.skill?.id ?? null,
          rate: submission.rate != null ? Number(submission.rate) : null,
          vendor_id: submission.vendor?.id ?? null,
          prime_vendor_id: submission.prime_vendor?.id ?? null,
          implementation_partner_id: submission.implementation_partner?.id ?? null,
          client_id: submission.client?.id ?? null,
          submitted_on: submission.submitted_on,
          notes: submission.notes ?? null,
        };
        const changes = Object.fromEntries(Object.entries(payload).filter(([k, v]) => before[k] !== v));
        if (Object.keys(changes).length === 0) {
          setError("Nothing has changed.");
          setSaving(false);
          return;
        }
        result = await updateSubmission(token, submission.submission_id, changes);
      } else {
        result = await addSubmission(token, {
          ...payload,
          consultant_id: form.consultant.consultant_id,
          ...(management && form.marketer_id ? { marketer_id: form.marketer_id } : {}),
        });
      }
      onSaved(result, isEdit ? "Submission updated successfully" : "Submission added successfully");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const required = (field) => touched && missing[field];

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md" scroll="paper">
      <Box component="form" onSubmit={save} noValidate sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, borderBottom: `1px solid ${BORDER}` }}>
          <Box sx={{ flex: 1 }}>
            <Typography sx={{ fontWeight: 700, fontSize: 18 }}>
              {isEdit ? `Edit submission #${submission.submission_id}` : "Add submission"}
            </Typography>
            <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>
              {isEdit
                ? `${submission.consultant.name} · ${submission.marketer.name}. Status is changed with “Update status”.`
                : "The profile starts at “Submitted to Vendor”. Fields marked * are required."}
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={onClose} disabled={saving}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: "20px !important" }}>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
              {error}
            </Alert>
          )}

          {!isEdit && (
            <Section title="Consultant">
              <Box sx={{ gridColumn: management ? "auto" : "1 / -1" }}>
                <ConsultantPicker token={token} value={form.consultant} onChange={set("consultant")} required
                  error={required("consultant")} />
              </Box>
              {management && (
                <TextField
                  select
                  size="small"
                  label="Submitted by (marketer)"
                  value={form.marketer_id}
                  onChange={(e) => set("marketer_id")(e.target.value)}
                  helperText="Leave as yourself, or record it for a marketer."
                >
                  <MenuItem value="">Myself</MenuItem>
                  {marketers.map((m) => (
                    <MenuItem key={m.id} value={m.id}>{m.name}</MenuItem>
                  ))}
                </TextField>
              )}
            </Section>
          )}

          <Section title="Requirement">
            <ListPicker token={token} list="skill" value={form.skill_id} onChange={set("skill_id")} required
              error={required("skill_id")} onAdded={onNotice} />
            <TextField
              size="small"
              type="number"
              label="Rate"
              value={form.rate}
              onChange={(e) => set("rate")(e.target.value)}
              helperText=" "
              slotProps={{
                htmlInput: { min: 0, step: "0.01" },
                input: {
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                  endAdornment: <InputAdornment position="end">/hr</InputAdornment>,
                },
              }}
            />
          </Section>

          <Section
            title="Submission chain"
            hint="Vendor and client are required. Add the prime vendor or implementation partner only if the profile goes through them."
          >
            <ListPicker token={token} list="vendor" value={form.vendor_id} onChange={set("vendor_id")} required
              error={required("vendor_id")} onAdded={onNotice} />
            <ListPicker token={token} list="client" value={form.client_id} onChange={set("client_id")} required
              label="End client" error={required("client_id")} onAdded={onNotice} />
            <ListPicker token={token} list="primeVendor" value={form.prime_vendor_id} onChange={set("prime_vendor_id")}
              label="Prime vendor (optional)" onAdded={onNotice} />
            <ListPicker token={token} list="implementationPartner" value={form.implementation_partner_id}
              onChange={set("implementation_partner_id")} label="Implementation partner (optional)" onAdded={onNotice} />
          </Section>

          <Section title="Date and notes">
            <TextField
              size="small"
              type="date"
              label="Submitted to vendor on"
              required
              value={form.submitted_on}
              onChange={(e) => set("submitted_on")(e.target.value)}
              error={required("submitted_on")}
              helperText=" "
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: todayIso() } }}
            />
            <Box />
            <TextField
              label="Notes"
              multiline
              minRows={3}
              value={form.notes}
              onChange={(e) => set("notes")(e.target.value)}
              sx={{ gridColumn: "1 / -1" }}
              slotProps={{ htmlInput: { maxLength: 4000 } }}
            />
          </Section>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 1.75, borderTop: `1px solid ${BORDER}`, bgcolor: "#f9fafb" }}>
          <Button onClick={onClose} disabled={saving} color="inherit">Cancel</Button>
          <Box sx={{ flex: 1 }} />
          <Button type="submit" variant="contained" disabled={saving} sx={{ minWidth: 150 }}>
            {saving ? <CircularProgress size={20} color="inherit" /> : isEdit ? "Save changes" : "Add submission"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}