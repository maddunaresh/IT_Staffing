import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  ListSubheader,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

import { updateSubmissionStatus } from "../../marketingApi";
import { BORDER, ListPicker, StatusChip, TEXT_MUTED, todayIso } from "./shared";

const STAGE_ORDER = ["vendor", "prime_vendor", "implementation_partner", "client", "closed"];

// Move a submission to a new status, or add a progress note (same status + notes).
export default function StatusUpdateDialog({ open, session, submission, statuses, onClose, onSaved, onNotice }) {
  const token = session.token;
  const [status, setStatus] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [primeVendorId, setPrimeVendorId] = useState(null);
  const [partnerId, setPartnerId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open && submission) {
      setStatus(submission.status);
      setReason("");
      setNotes("");
      setEffectiveDate(todayIso());
      setPrimeVendorId(null);
      setPartnerId(null);
      setError("");
    }
  }, [open, submission]);

  const info = useMemo(() => statuses.find((s) => s.status === status), [statuses, status]);
  const grouped = useMemo(
    () => STAGE_ORDER.map((stage) => ({ stage, items: statuses.filter((s) => s.stage === stage) })).filter((g) => g.items.length),
    [statuses]
  );

  if (!submission) return null;

  const sameStatus = status === submission.status;
  const needsPv = info?.needs_prime_vendor && !submission.prime_vendor;
  const needsIp = info?.needs_implementation_partner && !submission.implementation_partner;

  async function save(event) {
    event.preventDefault();
    if (sameStatus && !notes.trim()) {
      setError("Choose a new status, or add notes to record an update without changing it.");
      return;
    }
    if (info?.requires_reason && !reason.trim()) {
      setError(`A reason is required for “${status}”.`);
      return;
    }
    if (needsPv && !primeVendorId) {
      setError("Choose the prime vendor for this status.");
      return;
    }
    if (needsIp && !partnerId) {
      setError("Choose the implementation partner for this status.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await updateSubmissionStatus(token, submission.submission_id, {
        status,
        reason: info?.requires_reason ? reason.trim() : null,
        notes: notes.trim() || null,
        effective_date: effectiveDate || null,
        ...(needsPv ? { prime_vendor_id: primeVendorId } : {}),
        ...(needsIp ? { implementation_partner_id: partnerId } : {}),
      });
      onSaved(result, sameStatus ? "Note added" : `Status updated to “${status}”`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={save} noValidate>
        <DialogTitle sx={{ borderBottom: `1px solid ${BORDER}` }}>
          <Typography sx={{ fontWeight: 700, fontSize: 18 }}>Update status</Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 0.5 }}>
            <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>
              #{submission.submission_id} · {submission.consultant.name} → {submission.client.name} · now
            </Typography>
            <StatusChip status={submission.status} outcome={submission.outcome} />
          </Stack>
        </DialogTitle>

        <DialogContent sx={{ pt: "20px !important" }}>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>
              {error}
            </Alert>
          )}
          <Stack spacing={2}>
            <TextField
              select
              size="small"
              label="New status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setError("");
              }}
              helperText={
                sameStatus
                  ? "Same as now: saving adds a progress note."
                  : info?.counts_as_submission
                    ? "From this status on, it counts as a client submission."
                    : " "
              }
            >
              {grouped.flatMap((group) => [
                <ListSubheader key={`h-${group.stage}`}>{group.items[0].stage_label}</ListSubheader>,
                ...group.items.map((s) => (
                  <MenuItem key={s.status} value={s.status}>
                    {s.status}
                    {s.status === submission.status ? " (current)" : ""}
                  </MenuItem>
                )),
              ])}
            </TextField>

            {needsPv && (
              <ListPicker token={token} list="primeVendor" value={primeVendorId} onChange={setPrimeVendorId}
                required label="Prime vendor" onAdded={onNotice} />
            )}
            {needsIp && (
              <ListPicker token={token} list="implementationPartner" value={partnerId} onChange={setPartnerId}
                required label="Implementation partner" onAdded={onNotice} />
            )}

            {info?.requires_reason && (
              <TextField
                label="Reason"
                required
                multiline
                minRows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why was it rejected / withdrawn?"
                slotProps={{ htmlInput: { maxLength: 1000 } }}
              />
            )}

            <TextField
              label="Notes"
              multiline
              minRows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Screening call details, feedback, next steps…"
              slotProps={{ htmlInput: { maxLength: 4000 } }}
            />

            <TextField
              size="small"
              type="date"
              label="Date it happened"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
              helperText="Change this if you're recording an update from an earlier day."
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { min: submission.submitted_on, max: todayIso() },
              }}
            />
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 1.75, borderTop: `1px solid ${BORDER}`, bgcolor: "#f9fafb" }}>
          <Button onClick={onClose} disabled={saving} color="inherit">Cancel</Button>
          <Box sx={{ flex: 1 }} />
          <Button type="submit" variant="contained" disabled={saving} sx={{ minWidth: 140 }}>
            {saving ? <CircularProgress size={20} color="inherit" /> : sameStatus ? "Add note" : "Update status"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}