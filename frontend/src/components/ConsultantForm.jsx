import { useEffect, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";

import {
  addConsultant,
  addSkill,
  addWorkAuthorization,
  updateConsultant,
} from "../api";

const emptyAddress = { street: "", landmark: "", city: "", state: "", zip_code: "" };
const emptyEducation = {
  degree_type: "bachelors",
  university_name: "",
  specialization: "",
  graduation_year: "",
};

const emptyForm = {
  email: "",
  first_name: "",
  middle_name: "",
  last_name: "",
  primary_contact_number: "",
  secondary_contact_number: "",
  date_of_birth: "",
  pay_rate: "",
  us_entry_date: "",
  visa_expiration_date: "",
  marketing_location: "",
  residing_in_guest_house: false,
  guest_house_move_in_date: "",
  has_address: false,
  current_address: emptyAddress,
  preferred_states: [],
  open_to_relocate: false,
  education: [],
  current_dl_state: "",
  skill_id: "",
  work_authorization_id: "",
  priority: "Normal",
};

// Turn a consultant from the API into form values (null -> "").
function toForm(consultant) {
  if (!consultant) return emptyForm;

  const form = { ...emptyForm };
  for (const key of Object.keys(emptyForm)) {
    if (consultant[key] !== undefined && consultant[key] !== null) {
      form[key] = consultant[key];
    }
  }
  form.has_address = Boolean(consultant.current_address);
  form.current_address = { ...emptyAddress, ...(consultant.current_address ?? {}) };
  for (const key of Object.keys(form.current_address)) {
    form.current_address[key] ??= "";
  }
  form.education = (consultant.education ?? []).map((item) => ({
    ...item,
    graduation_year: String(item.graduation_year ?? ""),
  }));
  form.pay_rate = consultant.pay_rate != null ? String(consultant.pay_rate) : "";
  return form;
}

const blankToNull = (value) => {
  const text = typeof value === "string" ? value.trim() : value;
  return text === "" || text === undefined ? null : text;
};

// Turn form values into the JSON body the API expects.
function toPayload(form) {
  const address = form.has_address
    ? {
        street: form.current_address.street.trim(),
        landmark: blankToNull(form.current_address.landmark),
        city: form.current_address.city.trim(),
        state: form.current_address.state,
        zip_code: form.current_address.zip_code.trim(),
      }
    : null;

  return {
    email: form.email.trim(),
    first_name: form.first_name.trim(),
    middle_name: blankToNull(form.middle_name),
    last_name: form.last_name.trim(),
    primary_contact_number: form.primary_contact_number.trim(),
    secondary_contact_number: blankToNull(form.secondary_contact_number),
    date_of_birth: blankToNull(form.date_of_birth),
    pay_rate: form.pay_rate === "" ? null : Number(form.pay_rate),
    us_entry_date: blankToNull(form.us_entry_date),
    visa_expiration_date: blankToNull(form.visa_expiration_date),
    marketing_location: blankToNull(form.marketing_location),
    residing_in_guest_house: form.residing_in_guest_house,
    guest_house_move_in_date: form.residing_in_guest_house
      ? blankToNull(form.guest_house_move_in_date)
      : null,
    current_address: address,
    preferred_states: form.preferred_states,
    open_to_relocate: form.open_to_relocate,
    education: form.education.map((item) => ({
      degree_type: item.degree_type,
      university_name: item.university_name.trim(),
      specialization: item.specialization.trim(),
      graduation_year: Number(item.graduation_year),
    })),
    current_dl_state: blankToNull(form.current_dl_state),
    // The API needs real numbers here, not strings.
    skill_id: Number(form.skill_id),
    work_authorization_id:
      form.work_authorization_id === "" ? null : Number(form.work_authorization_id),
    priority: form.priority,
  };
}

function Section({ title, children }) {
  return (
    <Box>
      {title && (
        <Typography variant="subtitle1" sx={{ mb: 1.5, fontWeight: 700 }}>
          {title}
        </Typography>
      )}
      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

// Small dialog for Managers / Super Admins to add a new skill or work authorization.
function AddLookupDialog({ open, title, onClose, onSave }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setName("");
      setError("");
    }
  }, [open]);

  async function handleSave() {
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onSave(name.trim());
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <TextField
          autoFocus
          fullWidth
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          slotProps={{ htmlInput: { maxLength: 100 } }}
          sx={{ mt: 1 }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={handleSave} disabled={busy || !name.trim()}>
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function ConsultantForm({
  open,
  token,
  consultant, // null = add new, object = edit
  lookups, // { skills, workAuthorizations, states }
  canEditLookups,
  onLookupAdded,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lookupDialog, setLookupDialog] = useState(null); // "skill" | "work" | null

  const isEdit = Boolean(consultant);

  useEffect(() => {
    if (open) {
      setForm(toForm(consultant));
      setError("");
    }
  }, [open, consultant]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const field = (key) => ({
    value: form[key],
    onChange: (e) => set(key, e.target.value),
    disabled: busy,
    fullWidth: true,
  });
  const setAddress = (key, value) =>
    setForm((current) => ({
      ...current,
      current_address: { ...current.current_address, [key]: value },
    }));
  const setEducation = (index, key, value) =>
    setForm((current) => ({
      ...current,
      education: current.education.map((item, i) =>
        i === index ? { ...item, [key]: value } : item
      ),
    }));

  const stateCodes = lookups.states.map((s) => s.code);
  const stateLabel = (code) =>
    lookups.states.find((s) => s.code === code)?.name ?? code;

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    if (form.residing_in_guest_house && !form.guest_house_move_in_date) {
      setError("Enter the guest house move-in date.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      const payload = toPayload(form);
      if (isEdit) {
        await updateConsultant(token, consultant.consultant_id, payload);
        onSaved(consultant.consultant_id);
      } else {
        const result = await addConsultant(token, payload);
        onSaved(result.consultant_id);
      }
    } catch (err) {
      setError(err.message || "Could not save the consultant.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLookup(name) {
    const item =
      lookupDialog === "skill"
        ? await addSkill(token, name)
        : await addWorkAuthorization(token, name);
    onLookupAdded();
    set(lookupDialog === "skill" ? "skill_id" : "work_authorization_id", item.id);
  }

  return (
    <Dialog
      open={open}
      // Only Cancel closes the form, so a stray click or Esc never loses typed data.
      onClose={() => {}}
      fullWidth
      maxWidth="md"
      scroll="paper"
    >
      <Box component="form" onSubmit={handleSubmit} aria-busy={busy}>
        <DialogTitle>{isEdit ? "Edit consultant" : "Add consultant"}</DialogTitle>

        <DialogContent dividers>
          <Stack spacing={3}>
            {error && <Alert severity="error">{error}</Alert>}

            <Section title="Basic details">
              <TextField label="First name" required {...field("first_name")}
                slotProps={{ htmlInput: { maxLength: 100 } }} />
              <TextField label="Middle name" {...field("middle_name")}
                slotProps={{ htmlInput: { maxLength: 100 } }} />
              <TextField label="Last name" required {...field("last_name")}
                slotProps={{ htmlInput: { maxLength: 100 } }} />
              <TextField label="Email" type="email" required {...field("email")}
                slotProps={{ htmlInput: { maxLength: 254 } }} />
              <TextField label="Primary contact number" required {...field("primary_contact_number")}
                slotProps={{ htmlInput: { minLength: 7, maxLength: 30 } }} />
              <TextField label="Secondary contact number" {...field("secondary_contact_number")}
                slotProps={{ htmlInput: { maxLength: 30 } }} />
              <TextField label="Date of birth" type="date" {...field("date_of_birth")}
                slotProps={{ inputLabel: { shrink: true } }} />
              <TextField select label="Priority" {...field("priority")}>
                {["Low", "Normal", "High"].map((p) => (
                  <MenuItem key={p} value={p}>{p}</MenuItem>
                ))}
              </TextField>
            </Section>

            <Divider />

            <Section title="Skill & work authorization">
              <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                <TextField select label="Skill" required {...field("skill_id")}>
                  {lookups.skills.map((s) => (
                    <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
                  ))}
                </TextField>
                {canEditLookups && (
                  <Tooltip title="Add a new skill">
                    <IconButton onClick={() => setLookupDialog("skill")} sx={{ mt: 1 }}>
                      <AddIcon />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
              <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                <TextField select label="Work authorization" {...field("work_authorization_id")}>
                  <MenuItem value=""><em>Not set</em></MenuItem>
                  {lookups.workAuthorizations.map((w) => (
                    <MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>
                  ))}
                </TextField>
                {canEditLookups && (
                  <Tooltip title="Add a new work authorization">
                    <IconButton onClick={() => setLookupDialog("work")} sx={{ mt: 1 }}>
                      <AddIcon />
                    </IconButton>
                  </Tooltip>
                )}
              </Stack>
              <TextField label="Pay rate ($/hr)" type="number" {...field("pay_rate")}
                slotProps={{ htmlInput: { min: 0, step: "0.01" } }} />
              <TextField label="US entry date" type="date" {...field("us_entry_date")}
                slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Visa expiration date" type="date" {...field("visa_expiration_date")}
                slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Marketing location" {...field("marketing_location")}
                slotProps={{ htmlInput: { maxLength: 60 } }} />
            </Section>

            <Divider />

            <Section title="Location & relocation">
              <Autocomplete
                multiple
                options={stateCodes}
                getOptionLabel={stateLabel}
                value={form.preferred_states}
                onChange={(_e, value) => set("preferred_states", value)}
                disabled={busy}
                renderInput={(params) => <TextField {...params} label="Preferred states" />}
                sx={{ gridColumn: { sm: "span 2" } }}
              />
              <TextField select label="Driving licence state" {...field("current_dl_state")}>
                <MenuItem value=""><em>Not set</em></MenuItem>
                {lookups.states.map((s) => (
                  <MenuItem key={s.code} value={s.code}>{s.name}</MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={form.open_to_relocate}
                    onChange={(e) => set("open_to_relocate", e.target.checked)}
                    disabled={busy}
                  />
                }
                label="Open to relocate"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={form.residing_in_guest_house}
                    onChange={(e) => set("residing_in_guest_house", e.target.checked)}
                    disabled={busy}
                  />
                }
                label="Residing in guest house"
              />
              {form.residing_in_guest_house && (
                <TextField label="Guest house move-in date" type="date" required
                  {...field("guest_house_move_in_date")}
                  slotProps={{ inputLabel: { shrink: true } }} />
              )}
            </Section>

            <Divider />

            <Box>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={form.has_address}
                    onChange={(e) => set("has_address", e.target.checked)}
                    disabled={busy}
                  />
                }
                label={<Typography sx={{ fontWeight: 700 }}>Add current address</Typography>}
              />
              {form.has_address && (
                <Box sx={{ mt: 1.5 }}>
                  <Section title="">
                    <TextField label="Street" required fullWidth disabled={busy}
                      value={form.current_address.street}
                      onChange={(e) => setAddress("street", e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 200 } }} />
                    <TextField label="Landmark" fullWidth disabled={busy}
                      value={form.current_address.landmark}
                      onChange={(e) => setAddress("landmark", e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 150 } }} />
                    <TextField label="City" required fullWidth disabled={busy}
                      value={form.current_address.city}
                      onChange={(e) => setAddress("city", e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 100 } }} />
                    <TextField select label="State" required fullWidth disabled={busy}
                      value={form.current_address.state}
                      onChange={(e) => setAddress("state", e.target.value)}>
                      {lookups.states.map((s) => (
                        <MenuItem key={s.code} value={s.code}>{s.name}</MenuItem>
                      ))}
                    </TextField>
                    <TextField label="ZIP code" required fullWidth disabled={busy}
                      value={form.current_address.zip_code}
                      onChange={(e) => setAddress("zip_code", e.target.value)}
                      helperText="12345 or 12345-6789"
                      slotProps={{ htmlInput: { pattern: "[0-9]{5}(-[0-9]{4})?" } }} />
                  </Section>
                </Box>
              )}
            </Box>

            <Divider />

            <Box>
              <Stack direction="row" sx={{ mb: 1.5, justifyContent: "space-between", alignItems: "center" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Education</Typography>
                <Button
                  startIcon={<AddIcon />}
                  disabled={busy || form.education.length >= 15}
                  onClick={() => set("education", [...form.education, { ...emptyEducation }])}
                >
                  Add education
                </Button>
              </Stack>

              {form.education.length === 0 && (
                <Typography color="text.secondary">No education added.</Typography>
              )}

              <Stack spacing={2}>
                {form.education.map((item, index) => (
                  <Box
                    key={index}
                    sx={{
                      display: "grid",
                      gap: 2,
                      alignItems: "start",
                      gridTemplateColumns: { xs: "1fr", md: "140px 1fr 1fr 120px 40px" },
                    }}
                  >
                    <TextField select label="Degree" disabled={busy} value={item.degree_type}
                      onChange={(e) => setEducation(index, "degree_type", e.target.value)}>
                      <MenuItem value="bachelors">Bachelors</MenuItem>
                      <MenuItem value="masters">Masters</MenuItem>
                      <MenuItem value="other">Other</MenuItem>
                    </TextField>
                    <TextField label="University" required disabled={busy} value={item.university_name}
                      onChange={(e) => setEducation(index, "university_name", e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 200 } }} />
                    <TextField label="Specialization" required disabled={busy} value={item.specialization}
                      onChange={(e) => setEducation(index, "specialization", e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 150 } }} />
                    <TextField label="Year" type="number" required disabled={busy} value={item.graduation_year}
                      onChange={(e) => setEducation(index, "graduation_year", e.target.value)}
                      slotProps={{ htmlInput: { min: 1900, max: 2100 } }} />
                    <IconButton
                      aria-label="Remove education"
                      disabled={busy}
                      onClick={() =>
                        set("education", form.education.filter((_, i) => i !== index))
                      }
                      sx={{ mt: 1 }}
                    >
                      <DeleteOutlineIcon />
                    </IconButton>
                  </Box>
                ))}
              </Stack>
            </Box>
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {busy && <CircularProgress size={18} color="inherit" sx={{ mr: 1 }} />}
            {isEdit ? "Save changes" : "Add consultant"}
          </Button>
        </DialogActions>
      </Box>

      <AddLookupDialog
        open={lookupDialog !== null}
        title={lookupDialog === "skill" ? "Add skill" : "Add work authorization"}
        onClose={() => setLookupDialog(null)}
        onSave={saveLookup}
      />
    </Dialog>
  );
}