import { useEffect, useState } from "react";
import { Alert, Box, Button, CircularProgress, Drawer, IconButton, Stack, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import SyncAltIcon from "@mui/icons-material/SyncAlt";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";

import { getSubmissionById } from "../../marketingApi";
import { BORDER, STAGES, StatusChip, TEXT_DARK, TEXT_MUTED, formatDate, formatDateTime, formatRate } from "./shared";

function Info({ label, value }) {
  const empty = value === null || value === undefined || value === "" || value === "—";
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontSize: 12.5, fontWeight: 600, color: TEXT_MUTED }}>{label}</Typography>
      <Typography sx={{ fontSize: 14, color: empty ? "#98a2b3" : TEXT_DARK, wordBreak: "break-word" }}>
        {empty ? "Not provided" : value}
      </Typography>
    </Box>
  );
}

// Vendor -> (PV) -> (IP) -> Client, with the current stage highlighted.
function Chain({ s }) {
  const steps = STAGES.map((stage) => ({
    ...stage,
    name:
      stage.id === "vendor" ? s.vendor?.name
        : stage.id === "prime_vendor" ? s.prime_vendor?.name
          : stage.id === "implementation_partner" ? s.implementation_partner?.name
            : s.client?.name,
  })).filter((step) => step.name);

  return (
    <Stack direction="row" sx={{ alignItems: "stretch", flexWrap: "wrap", rowGap: 1 }}>
      {steps.map((step, i) => {
        const current = s.stage === step.id;
        const rejectedHere = current && s.outcome === "rejected";
        const approvedHere = current && s.outcome === "approved";
        const color = rejectedHere ? "#b91c1c" : approvedHere ? "#047857" : current ? "#1d4ed8" : TEXT_DARK;
        return (
          <Stack key={step.id} direction="row" sx={{ alignItems: "center" }}>
            <Box
              sx={{
                px: 1.5,
                py: 1,
                borderRadius: "8px",
                border: "1px solid",
                borderColor: current ? color : BORDER,
                bgcolor: rejectedHere ? "#fef2f2" : approvedHere ? "#ecfdf5" : current ? "#eff6ff" : "#fff",
                minWidth: 110,
              }}
            >
              <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: TEXT_MUTED, textTransform: "uppercase", letterSpacing: 0.3 }}>
                {step.label}
              </Typography>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color }}>{step.name}</Typography>
            </Box>
            {i < steps.length - 1 && <ChevronRightIcon sx={{ color: "#98a2b3", mx: 0.25 }} />}
          </Stack>
        );
      })}
    </Stack>
  );
}

function History({ items }) {
  return (
    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {items.map((h, i) => {
        const title =
          h.action === "created" ? "Submitted to vendor"
            : h.action === "details_updated" ? "Details edited"
              : h.action === "note" ? `Note · ${h.to_status}`
                : `${h.from_status} → ${h.to_status}`;
        const dot = h.to_status.includes("Rejected") ? "#dc2626" : h.to_status === "Client Approved" ? "#059669" : "#2563eb";
        return (
          <Box component="li" key={h.history_id} sx={{ display: "flex", gap: 1.5, pb: i < items.length - 1 ? 2.25 : 0, position: "relative" }}>
            {i < items.length - 1 && (
              <Box sx={{ position: "absolute", left: 5, top: 14, bottom: 0, width: 2, bgcolor: BORDER }} />
            )}
            <Box sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: dot, mt: 0.6, flexShrink: 0, zIndex: 1 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: TEXT_DARK }}>{title}</Typography>
              {h.reason && (
                <Typography sx={{ fontSize: 13.5, color: "#b91c1c" }}>Reason: {h.reason}</Typography>
              )}
              {h.notes && <Typography sx={{ fontSize: 13.5, color: TEXT_DARK, whiteSpace: "pre-wrap" }}>{h.notes}</Typography>}
              <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>
                {h.changed_by.name} · happened {formatDate(h.effective_date)} · saved {formatDateTime(h.changed_at)}
              </Typography>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

export default function SubmissionDetails({ open, session, submissionId, reloadKey, showMarketer, onClose, onEdit, onUpdateStatus }) {
  const [s, setS] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !submissionId) return;
    let active = true;
    setLoading(true);
    setError("");
    getSubmissionById(session.token, submissionId)
      .then((data) => active && setS(data))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open, submissionId, reloadKey, session.token]);

  useEffect(() => {
    if (!open) setS(null);
  }, [open]);

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", md: 760 }, bgcolor: "#f9fafb" } } }}>
      <Stack direction="row" spacing={1.5} sx={{ px: 3, py: 2, bgcolor: "#fff", borderBottom: `1px solid ${BORDER}`, alignItems: "center" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 12, color: TEXT_MUTED }}>Marketing / Submissions</Typography>
          <Typography noWrap sx={{ fontWeight: 700, fontSize: 17 }}>
            {s ? `#${s.submission_id} · ${s.consultant.name}` : "Submission"}
          </Typography>
        </Box>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </Stack>

      <Box sx={{ flex: 1, overflowY: "auto", p: 3 }}>
        {loading && !s && (
          <Box sx={{ display: "grid", placeItems: "center", py: 10 }}>
            <CircularProgress />
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}

        {s && (
          <Stack spacing={2.5}>
            <Box sx={{ bgcolor: "#fff", border: `1px solid ${BORDER}`, borderRadius: "8px", p: 2.5 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, mb: 2 }}>
                <Stack direction="row" spacing={1} sx={{ flex: 1, alignItems: "center", flexWrap: "wrap", rowGap: 1 }}>
                  <StatusChip status={s.status} outcome={s.outcome} size="medium" />
                  {s.counts_as_submission && (
                    <Typography sx={{ fontSize: 13, color: "#047857", fontWeight: 600 }}>
                      ✓ Counted as a client submission ({formatDate(s.client_submitted_on)})
                    </Typography>
                  )}
                </Stack>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" size="small" startIcon={<EditOutlinedIcon />} onClick={() => onEdit(s)}>Edit</Button>
                  <Button variant="contained" size="small" startIcon={<SyncAltIcon />} onClick={() => onUpdateStatus(s)}>
                    Update status
                  </Button>
                </Stack>
              </Stack>
              <Chain s={s} />
              {s.rejection_reason && (
                <Alert severity={s.outcome === "rejected" ? "error" : "info"} sx={{ mt: 2 }}>
                  {s.outcome === "rejected" ? "Rejection reason" : "Reason"}: {s.rejection_reason}
                </Alert>
              )}
            </Box>

            <Box sx={{ bgcolor: "#fff", border: `1px solid ${BORDER}`, borderRadius: "8px", p: 2.5 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 15, mb: 2 }}>Details</Typography>
              <Box sx={{ display: "grid", gap: 2.25, gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" } }}>
                <Info label="Consultant" value={s.consultant.name} />
                <Info label="Email" value={s.consultant.email} />
                <Info label="Phone" value={s.consultant.phone} />
                <Info label="Skill" value={s.skill?.name} />
                <Info label="Rate" value={formatRate(s.rate)} />
                {showMarketer && <Info label="Marketer" value={s.marketer.name} />}
                <Info label="Submitted to vendor" value={formatDate(s.submitted_on)} />
                <Info label="Reached client" value={s.client_submitted_on ? formatDate(s.client_submitted_on) : ""} />
                <Info label="Last updated" value={`${formatDateTime(s.updated_at)}${s.updated_by ? ` by ${s.updated_by.name}` : ""}`} />
              </Box>
              {s.notes && (
                <Box sx={{ mt: 2.25 }}>
                  <Info label="Latest notes" value={s.notes} />
                </Box>
              )}
            </Box>

            <Box sx={{ bgcolor: "#fff", border: `1px solid ${BORDER}`, borderRadius: "8px", p: 2.5 }}>
              <Typography sx={{ fontWeight: 700, fontSize: 15, mb: 2 }}>History</Typography>
              <History items={s.history} />
            </Box>
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}