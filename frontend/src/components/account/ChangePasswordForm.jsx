import { useState } from "react";
import { Alert, Box, Button, IconButton, InputAdornment, Stack, TextField, Typography } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";

import { changePassword } from "../../api";

// Same rule as the server (backend/app/core/passwords.py). The server always has the final say.
export function passwordChecks(password, user) {
  const lowered = password.toLowerCase();
  const personal = [user.email.split("@")[0], ...user.full_name.split(" ")]
    .map((part) => part.toLowerCase())
    .filter((part) => part.length >= 3);
  return [
    { label: "At least 12 characters", ok: password.length >= 12 },
    { label: "An upper-case and a lower-case letter", ok: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: "A number", ok: /[0-9]/.test(password) },
    { label: "A symbol such as ! @ # $", ok: /[^A-Za-z0-9]/.test(password) },
    { label: "Not your name or email", ok: password.length > 0 && !personal.some((part) => lowered.includes(part)) },
  ];
}

function PasswordField({ label, value, onChange, autoComplete, autoFocus, disabled, error, helperText }) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      label={label}
      type={show ? "text" : "password"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      disabled={disabled}
      error={error}
      helperText={helperText}
      required
      fullWidth
      slotProps={{
        htmlInput: { maxLength: 128 },
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                onClick={() => setShow((v) => !v)}
                edge="end"
                size="small"
              >
                {show ? <VisibilityOffOutlined fontSize="small" /> : <VisibilityOutlined fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

/**
 * Change-password form, used on the first-sign-in screen and from the user menu.
 * onChanged(result) receives the new session { access_token, user }.
 */
export default function ChangePasswordForm({ session, onChanged, onCancel, submitLabel = "Change password", currentLabel = "Current password" }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const checks = passwordChecks(next, session.user);
  const strong = checks.every((c) => c.ok);
  const mismatch = confirm.length > 0 && confirm !== next;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!strong) return setError("The new password does not meet all the rules yet.");
    if (next !== confirm) return setError("The two new passwords do not match.");
    if (next === current) return setError("The new password must be different from the current one.");

    setBusy(true);
    setError("");
    try {
      const result = await changePassword(session.token, current, next);
      onChanged(result);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <PasswordField label={currentLabel} value={current} onChange={setCurrent} autoComplete="current-password" autoFocus disabled={busy} />
        <PasswordField label="New password" value={next} onChange={setNext} autoComplete="new-password" disabled={busy} />

        <Box component="ul" aria-label="Password rules" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 0.5 }}>
          {checks.map((c) => (
            <Stack component="li" key={c.label} direction="row" spacing={1} sx={{ alignItems: "center" }}>
              {c.ok ? (
                <CheckCircleIcon sx={{ fontSize: 17, color: "#16a34a" }} />
              ) : (
                <RadioButtonUncheckedIcon sx={{ fontSize: 17, color: "#98a2b3" }} />
              )}
              <Typography sx={{ fontSize: 13.5, color: c.ok ? "#166534" : "#667085" }}>
                {c.label}
                <Box component="span" sx={{ position: "absolute", left: -9999 }}>{c.ok ? " (done)" : " (not yet)"}</Box>
              </Typography>
            </Stack>
          ))}
        </Box>

        <PasswordField
          label="Confirm new password"
          value={confirm}
          onChange={setConfirm}
          autoComplete="new-password"
          disabled={busy}
          error={mismatch}
          helperText={mismatch ? "Does not match the new password" : " "}
        />

        <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
          {onCancel && (
            <Button onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant="contained" disabled={busy || !current || !strong || next !== confirm} size="large">
            {busy ? "Saving…" : submitLabel}
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}