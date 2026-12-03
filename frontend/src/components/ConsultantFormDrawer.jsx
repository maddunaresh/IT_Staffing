import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import {
  Alert,
  Autocomplete,
  Backdrop,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlinedIcon from "@mui/icons-material/DeleteOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";

import { addConsultant, updateConsultant, uploadDocument } from "../api";

const STEPS = ["Personal details", "Work & visa", "Location & education", "Documents"];
const STEP_DESCRIPTIONS = [
  "Name, contact details and priority.",
  "Skill, work authorization, pay rate and visa dates.",
  "Preferred locations, address and education.",
  "Resume and supporting documents.",
];
const MAX_PDF_BYTES = 5 * 1024 * 1024;

const emptyAddress = { street: "", landmark: "", city: "", state: "", zip_code: "" };
const emptyEducation = { degree_type: "bachelors", university_name: "", specialization: "", graduation_year: "" };

const emptyForm = {
  first_name: "",
  middle_name: "",
  last_name: "",
  email: "",
  primary_contact_number: "",
  secondary_contact_number: "",
  date_of_birth: "",
  priority: "Normal",
  skill_id: "",
  work_authorization_id: "",
  pay_rate: "",
  marketing_location: "",
  us_entry_date: "",
  visa_expiration_date: "",
  preferred_states: [],
  current_dl_state: "",
  open_to_relocate: false,
  residing_in_guest_house: false,
  guest_house_move_in_date: "",
  has_address: false,
  current_address: emptyAddress,
  education: [],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// API consultant -> form values (null becomes "").
function toForm(consultant) {
  if (!consultant) return emptyForm;
  const form = { ...emptyForm };
  for (const key of Object.keys(emptyForm)) {
    if (consultant[key] !== undefined && consultant[key] !== null) form[key] = consultant[key];
  }
  form.pay_rate = consultant.pay_rate != null ? String(consultant.pay_rate) : "";
  form.has_address = Boolean(consultant.current_address);
  form.current_address = { ...emptyAddress };
  for (const key of Object.keys(emptyAddress)) {
    form.current_address[key] = consultant.current_address?.[key] ?? "";
  }
  form.education = (consultant.education ?? []).map((e) => ({
    ...e,
    graduation_year: String(e.graduation_year ?? ""),
  }));
  return form;
}

const blankToNull = (value) => {
  const text = typeof value === "string" ? value.trim() : value;
  return text === "" || text === undefined ? null : text;
};

// Form values -> JSON body for POST / PATCH /consultants.
function toPayload(form) {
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
    guest_house_move_in_date: form.residing_in_guest_house ? blankToNull(form.guest_house_move_in_date) : null,
    current_address: form.has_address
      ? {
          street: form.current_address.street.trim(),
          landmark: blankToNull(form.current_address.landmark),
          city: form.current_address.city.trim(),
          state: form.current_address.state,
          zip_code: form.current_address.zip_code.trim(),
        }
      : null,
    preferred_states: form.preferred_states,
    open_to_relocate: form.open_to_relocate,
    education: form.education.map((e) => ({
      degree_type: e.degree_type,
      university_name: e.university_name.trim(),
      specialization: e.specialization.trim(),
      graduation_year: Number(e.graduation_year),
    })),
    current_dl_state: blankToNull(form.current_dl_state),
    skill_id: Number(form.skill_id), // the API needs numbers, not strings
    work_authorization_id: form.work_authorization_id === "" ? null : Number(form.work_authorization_id),
    priority: form.priority,
  };
}

const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// ---------- Layout pieces ----------

const BORDER = "#e2e8f0";

// White inputs with soft borders and rounded corners.
const inputSx = {
  "& .MuiOutlinedInput-root": {
    bgcolor: "#fff",
    borderRadius: "6px",
    fontSize: 14,
    transition: "box-shadow 0.15s",
    "& fieldset": { borderColor: "#d0d5dd" },
    "&:hover fieldset": { borderColor: "#98a2b3" },
    "&.Mui-focused": { boxShadow: "0 0 0 3px rgba(37, 99, 235, 0.15)" },
    "&.Mui-focused fieldset": { borderWidth: "1px" },
  },
  "& .MuiOutlinedInput-input": { py: 1.1 },
};

// Links each label above to the input below it (for screen readers and label clicks).
const FieldContext = createContext(null);

function Input({ slotProps, ...props }) {
  const ctx = useContext(FieldContext);
  const merged = { ...slotProps };
  if (props.select && ctx) {
    merged.select = {
      ...slotProps?.select,
      SelectDisplayProps: { "aria-labelledby": ctx.labelId },
    };
  }
  return <TextField size="small" fullWidth sx={inputSx} id={ctx?.id} slotProps={merged} {...props} />;
}

// Label above the input, like a classic form.
function Field({ label, required, hint, span = 1, children }) {
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <Box sx={{ gridColumn: { xs: "auto", sm: `span ${Math.min(span, 2)}`, md: `span ${span}` }, minWidth: 0 }}>
      <Typography component="label" id={labelId} htmlFor={id}
        sx={{ display: "block", fontSize: 13, fontWeight: 600, color: "#334155", mb: 0.75 }}>
        {label}
        {required && <Box component="span" aria-hidden="true" sx={{ color: "error.main", ml: 0.25 }}>*</Box>}
      </Typography>
      <FieldContext.Provider value={{ id, labelId }}>{children}</FieldContext.Provider>
      {hint && (
        <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.5 }}>{hint}</Typography>
      )}
    </Box>
  );
}

// 1 column on phones, 2 on tablets, 3 on laptops and bigger.
function Grid({ children }) {
  return (
    <Box
      sx={{
        display: "grid",
        columnGap: 2.5,
        rowGap: 2.25,
        gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
      }}
    >
      {children}
    </Box>
  );
}

// A titled group of fields. Groups are separated by a thin line.
function Section({ title, subtitle, action, children }) {
  return (
    <Box className="form-section">
      <Stack direction="row" spacing={2} sx={{ mb: 2.25, alignItems: "flex-start" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15, color: "#101828" }}>{title}</Typography>
          {subtitle && <Typography sx={{ fontSize: 13, color: "#667085", mt: 0.25 }}>{subtitle}</Typography>}
        </Box>
        {action}
      </Stack>
      {children}
    </Box>
  );
}

// Autocomplete that takes its id from the Field around it.
function PreferredStates(props) {
  const ctx = useContext(FieldContext);
  return <Autocomplete id={ctx?.id} {...props} />;
}

// A clickable yes/no card instead of a bare checkbox.
function OptionCard({ checked, onChange, title, description }) {
  return (
    <Box
      component="label"
      sx={{
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        p: 1.5,
        pr: 2,
        borderRadius: "8px",
        cursor: "pointer",
        border: "1px solid",
        borderColor: checked ? "primary.main" : "#cbd5e1",
        bgcolor: checked ? "#eff6ff" : "#fff",
        transition: "all 0.15s",
        "&:hover": { borderColor: "primary.main" },
      }}
    >
      <Checkbox checked={checked} onChange={(e) => onChange(e.target.checked)} sx={{ p: 0.25 }} />
      <Box>
        <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{title}</Typography>
        {description && <Typography sx={{ fontSize: 12.5, color: "text.secondary" }}>{description}</Typography>}
      </Box>
    </Box>
  );
}

export default function ConsultantFormDrawer({
  open,
  token,
  consultant, // null = add, object = edit
  lookups, // { skills, workAuthorizations, states }
  onClose,
  onSaved, // ({ consultantId, name, isEdit, failedDocuments })
}) {
  const isEdit = Boolean(consultant);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const stepRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setStep(0);
      setForm(toForm(consultant));
      setFiles([]);
      setError("");
    }
  }, [open, consultant]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const field = (key) => ({
    value: form[key],
    onChange: (e) => set(key, e.target.value),
    fullWidth: true,
    size: "small",
  });
  const setAddress = (key, value) =>
    setForm((f) => ({ ...f, current_address: { ...f.current_address, [key]: value } }));
  const setEducation = (index, key, value) =>
    setForm((f) => ({
      ...f,
      education: f.education.map((e, i) => (i === index ? { ...e, [key]: value } : e)),
    }));

  const stateName = (code) => lookups.states.find((s) => s.code === code)?.name ?? code;

  // Checks the fields on the current step before moving on.
  function validateStep() {
    // Dropdowns first: the browser's own check can't point at them clearly.
    if (step === 1 && !form.skill_id) {
      setError("Choose the consultant's skill.");
      return false;
    }
    if (stepRef.current && !stepRef.current.reportValidity()) return false;

    if (step === 2) {
      if (form.residing_in_guest_house && !form.guest_house_move_in_date) {
        setError("Enter the guest house move-in date.");
        return false;
      }
      if (form.has_address && !form.current_address.state) {
        setError("Choose the state for the current address.");
        return false;
      }
    }
    setError("");
    return true;
  }

  function next() {
    if (validateStep()) setStep((s) => s + 1);
  }

  function back() {
    setError("");
    setStep((s) => s - 1);
  }

  function addFiles(event) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = ""; // allow choosing the same file again
    const problems = [];
    const good = [];
    for (const file of picked) {
      if (!file.name.toLowerCase().endsWith(".pdf")) problems.push(`${file.name} is not a PDF`);
      else if (file.size > MAX_PDF_BYTES) problems.push(`${file.name} is larger than 5 MB`);
      else good.push(file);
    }
    setFiles((current) => [...current, ...good]);
    setError(problems.join(". "));
  }

  async function submit() {
    if (saving) return;
    setSaving(true);
    setError("");

    const work = async () => {
      const payload = toPayload(form);
      let consultantId;
      if (isEdit) {
        consultantId = consultant.consultant_id;
        await updateConsultant(token, consultantId, payload);
      } else {
        consultantId = (await addConsultant(token, payload)).consultant_id;
      }

      // Upload documents one by one; the consultant is saved even if one fails.
      const failedDocuments = [];
      for (const file of files) {
        try {
          await uploadDocument(token, consultantId, file);
        } catch (err) {
          failedDocuments.push(`${file.name}: ${err.message}`);
        }
      }
      return { consultantId, failedDocuments };
    };

    try {
      // Show the loading indicator for at least 1.5 seconds.
      const [result] = await Promise.all([work(), sleep(1500)]);
      onSaved({
        ...result,
        isEdit,
        name: `${form.first_name.trim()} ${form.last_name.trim()}`,
      });
    } catch (err) {
      setError(err.message || "Could not save the consultant.");
      // Send the user back to the step that most likely has the problem.
      if (/email|first_name|last_name|contact|date_of_birth/.test(err.message)) setStep(0);
      else if (/skill|work_authorization|pay_rate|visa|us_entry/.test(err.message)) setStep(1);
      else if (/address|states|education|guest_house|dl_state/.test(err.message)) setStep(2);
    } finally {
      setSaving(false);
    }
  }

  const isLastStep = step === STEPS.length - 1;

  const select = (key, options, { placeholder = "Select…", allowEmpty = false } = {}) => (
    <Input
      select
      {...field(key)}
      slotProps={{
        select: {
          displayEmpty: true,
          renderValue: (value) =>
            value === "" || value === null || value === undefined ? (
              <Box component="span" sx={{ color: "text.disabled" }}>{placeholder}</Box>
            ) : (
              options.find((o) => o.value === value)?.label ?? value
            ),
        },
      }}
    >
      {allowEmpty && <MenuItem value=""><em>Not set</em></MenuItem>}
      {options.map((o) => (
        <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
      ))}
    </Input>
  );

  const stateOptions = lookups.states.map((s) => ({ value: s.code, label: s.name }));

  const progress = Math.round((step / STEPS.length) * 100);

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={() => {}} // only the X / Cancel buttons close it, so typed data isn't lost
      slotProps={{ paper: { sx: { bgcolor: "#f2f4f7" } } }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        {/* Top bar */}
        <Stack
          direction="row"
          spacing={2}
          sx={{ px: { xs: 2, md: 3 }, height: 60, flexShrink: 0, bgcolor: "#fff", borderBottom: `1px solid ${BORDER}`, alignItems: "center" }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 12, color: "#667085" }}>
              Recruiting / Consultants
            </Typography>
            <Typography noWrap sx={{ fontWeight: 700, fontSize: 17, color: "#101828", lineHeight: 1.3 }}>
              {isEdit ? `Edit consultant${consultant?.consultant_id ? ` · ID ${consultant.consultant_id}` : ""}` : "Add consultant"}
            </Typography>
          </Box>
          <IconButton aria-label="Close" onClick={onClose} disabled={saving}>
            <CloseIcon />
          </IconButton>
        </Stack>

        {/* Phones: slim progress bar instead of the side panel */}
        <Box sx={{ display: { xs: "block", md: "none" }, bgcolor: "#fff", px: 2, py: 1.5, borderBottom: `1px solid ${BORDER}` }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 0.75 }}>
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </Typography>
          <LinearProgress variant="determinate" value={((step + 1) / STEPS.length) * 100} sx={{ height: 6, borderRadius: 3 }} />
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, display: "flex", gap: 3, p: { xs: 0, md: 3 }, maxWidth: 1320, width: "100%", mx: "auto" }}>
          {/* Side steps */}
          <Box
            component="nav"
            aria-label="Form steps"
            sx={{
              display: { xs: "none", md: "flex" },
              flexDirection: "column",
              width: 280,
              flexShrink: 0,
              bgcolor: "#fff",
              border: `1px solid ${BORDER}`,
              borderRadius: "8px",
              p: 2,
              alignSelf: "flex-start",
            }}
          >
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: "#667085", letterSpacing: 0.4, px: 1, mb: 1 }}>
              STEPS
            </Typography>
            {STEPS.map((label, index) => {
              const done = index < step;
              const active = index === step;
              return (
                <Box
                  key={label}
                  component="button"
                  type="button"
                  disabled={!done || saving}
                  onClick={() => {
                    setError("");
                    setStep(index);
                  }}
                  aria-current={active ? "step" : undefined}
                  sx={{
                    all: "unset",
                    display: "flex",
                    gap: 1.5,
                    alignItems: "flex-start",
                    p: 1.25,
                    borderRadius: "6px",
                    cursor: done ? "pointer" : "default",
                    bgcolor: active ? "#eff6ff" : "transparent",
                    "&:hover": done ? { bgcolor: "#f9fafb" } : undefined,
                    "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                  }}
                >
                  <Box
                    sx={{
                      width: 26,
                      height: 26,
                      borderRadius: "50%",
                      flexShrink: 0,
                      display: "grid",
                      placeItems: "center",
                      fontSize: 13,
                      fontWeight: 700,
                      color: done || active ? "#fff" : "#667085",
                      bgcolor: done ? "success.main" : active ? "primary.main" : "#fff",
                      border: done || active ? "none" : "1.5px solid #d0d5dd",
                    }}
                  >
                    {done ? <CheckIcon sx={{ fontSize: 16 }} /> : index + 1}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontSize: 14, fontWeight: 600, color: active ? "primary.main" : "#101828" }}>
                      {label}
                    </Typography>
                    <Typography sx={{ fontSize: 12.5, color: "#667085", lineHeight: 1.4 }}>
                      {STEP_DESCRIPTIONS[index]}
                    </Typography>
                  </Box>
                </Box>
              );
            })}
            <Box sx={{ borderTop: `1px solid ${BORDER}`, mt: 1.5, pt: 2, px: 1 }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.75 }}>
                <Typography sx={{ fontSize: 12.5, color: "#667085" }}>Progress</Typography>
                <Typography sx={{ fontSize: 12.5, fontWeight: 700 }}>{progress}%</Typography>
              </Stack>
              <LinearProgress variant="determinate" value={progress} sx={{ height: 6, borderRadius: 3 }} />
            </Box>
          </Box>

          {/* Form card */}
          <Box
            component="form"
            ref={stepRef}
            noValidate
            id="consultant-step-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (isLastStep) submit();
              else next();
            }}
            sx={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              bgcolor: "#fff",
              border: { xs: "none", md: `1px solid ${BORDER}` },
              borderRadius: { xs: 0, md: "8px" },
              overflow: "hidden",
            }}
          >
            <Box sx={{ px: { xs: 2, md: 4 }, pt: 3, pb: 2.5, borderBottom: `1px solid ${BORDER}` }}>
              <Typography sx={{ fontSize: 12, fontWeight: 700, color: "primary.main", letterSpacing: 0.4 }}>
                STEP {step + 1} OF {STEPS.length}
              </Typography>
              <Typography sx={{ fontSize: 20, fontWeight: 700, color: "#101828", mt: 0.25 }}>
                {STEPS[step]}
              </Typography>
              <Typography sx={{ fontSize: 14, color: "#667085" }}>
                {STEP_DESCRIPTIONS[step]} Fields marked <Box component="span" sx={{ color: "error.main" }}>*</Box> are required.
              </Typography>
            </Box>

            <Box
              sx={{
                flex: 1,
                overflowY: "auto",
                px: { xs: 2, md: 4 },
                py: 3,
                "& .form-section + .form-section": { borderTop: `1px solid ${BORDER}`, pt: 3, mt: 3 },
              }}
            >
              {error && (
                <Alert severity="error" onClose={() => setError("")} sx={{ mb: 3 }}>
                  {error}
                </Alert>
              )}

              {step === 0 && (
                <>
                  <Section title="Basic information"
                    subtitle="The consultant's legal name and date of birth.">
                    <Grid>
                      <Field label="First name" required>
                        <Input placeholder="Enter first name" required {...field("first_name")}
                          slotProps={{ htmlInput: { maxLength: 100 } }} />
                      </Field>
                      <Field label="Middle name">
                        <Input placeholder="Enter middle name" {...field("middle_name")}
                          slotProps={{ htmlInput: { maxLength: 100 } }} />
                      </Field>
                      <Field label="Last name" required>
                        <Input placeholder="Enter last name" required {...field("last_name")}
                          slotProps={{ htmlInput: { maxLength: 100 } }} />
                      </Field>
                      <Field label="Date of birth">
                        <Input type="date" {...field("date_of_birth")} />
                      </Field>
                      <Field label="Priority" span={2}>
                        <ToggleButtonGroup
                          aria-label="Priority"
                          exclusive
                          size="small"
                          value={form.priority}
                          onChange={(_e, value) => value && set("priority", value)}
                          sx={{ "& .MuiToggleButton-root": { px: 3, textTransform: "none", fontWeight: 600, borderColor: "#cbd5e1" }, "& .MuiToggleButton-root:first-of-type": { borderRadius: "6px 0 0 6px" }, "& .MuiToggleButton-root:last-of-type": { borderRadius: "0 6px 6px 0" } }}
                        >
                          <ToggleButton value="Low">Low</ToggleButton>
                          <ToggleButton value="Normal">Normal</ToggleButton>
                          <ToggleButton value="High" color="error">High</ToggleButton>
                        </ToggleButtonGroup>
                      </Field>
                    </Grid>
                  </Section>

                  <Section title="Contact information"
                    subtitle="How the team will reach the consultant.">
                    <Grid>
                      <Field label="Email ID" required>
                        <Input type="email" placeholder="name@example.com" required {...field("email")}
                          slotProps={{ htmlInput: { maxLength: 254 } }} />
                      </Field>
                      <Field label="Phone (mobile)" required>
                        <Input placeholder="Enter mobile number" required {...field("primary_contact_number")}
                          slotProps={{ htmlInput: { minLength: 7, maxLength: 30 } }} />
                      </Field>
                      <Field label="Phone (secondary)">
                        <Input placeholder="Enter another number" {...field("secondary_contact_number")}
                          slotProps={{ htmlInput: { maxLength: 30 } }} />
                      </Field>
                    </Grid>
                  </Section>
                </>
              )}

              {step === 1 && (
                <>
                  <Section title="Skill and work authorization"
                    subtitle="What the consultant does and their right to work.">
                    <Grid>
                      <Field label="Skill" required>
                        {select("skill_id", lookups.skills.map((s) => ({ value: s.id, label: s.name })), { placeholder: "Select skill" })}
                      </Field>
                      <Field label="Work authorization">
                        {select(
                          "work_authorization_id",
                          lookups.workAuthorizations.map((w) => ({ value: w.id, label: w.name })),
                          { placeholder: "Select work authorization", allowEmpty: true }
                        )}
                      </Field>
                      <Field label="Pay rate">
                        <Input
                          type="number"
                          placeholder="0.00"
                          {...field("pay_rate")}
                          slotProps={{
                            htmlInput: { min: 0, step: "0.01" },
                            input: {
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                              endAdornment: <InputAdornment position="end">/hr</InputAdornment>,
                            },
                          }}
                        />
                      </Field>
                      <Field label="Marketing location">
                        <Input placeholder="Remote, Dallas TX…" {...field("marketing_location")}
                          slotProps={{ htmlInput: { maxLength: 60 } }} />
                      </Field>
                    </Grid>
                  </Section>

                  <Section title="Visa dates"
                    subtitle="Used to track upcoming visa expirations.">
                    <Grid>
                      <Field label="US entry date">
                        <Input type="date" {...field("us_entry_date")} />
                      </Field>
                      <Field label="Visa expiration date">
                        <Input type="date" {...field("visa_expiration_date")} />
                      </Field>
                    </Grid>
                  </Section>
                </>
              )}

              {step === 2 && (
                <>
                  <Section title="Location preferences"
                    subtitle="Where the consultant can work and where they live now.">
                    <Grid>
                      <Field label="Preferred states" span={2}>
                        <PreferredStates
                          multiple
                          size="small"
                          options={lookups.states.map((s) => s.code)}
                          getOptionLabel={stateName}
                          value={form.preferred_states}
                          onChange={(_e, value) => set("preferred_states", value)}
                          renderInput={(params) => (
                            <TextField {...params} sx={inputSx}
                              placeholder={form.preferred_states.length ? "" : "Select one or more states"} />
                          )}
                        />
                      </Field>
                      <Field label="Driving licence state">
                        {select("current_dl_state", stateOptions, { placeholder: "Select state", allowEmpty: true })}
                      </Field>
                    </Grid>

                    <Box
                      sx={{
                        display: "grid",
                        gap: 1.5,
                        mt: 2.5,
                        gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
                        alignItems: "start",
                      }}
                    >
                      <OptionCard
                        checked={form.open_to_relocate}
                        onChange={(v) => set("open_to_relocate", v)}
                        title="Open to relocate"
                        description="Willing to move for a project."
                      />
                      <OptionCard
                        checked={form.residing_in_guest_house}
                        onChange={(v) => set("residing_in_guest_house", v)}
                        title="Residing in guest house"
                        description="Staying in company housing."
                      />
                      {form.residing_in_guest_house && (
                        <Field label="Guest house move-in date" required>
                          <Input type="date" required {...field("guest_house_move_in_date")} />
                        </Field>
                      )}
                    </Box>
                  </Section>

                  <Section
                    title="Current address"
                    subtitle={form.has_address ? "Where the consultant lives today." : "Optional."}
                    action={
                      <Button
                        size="small"
                        variant={form.has_address ? "text" : "outlined"}
                        color={form.has_address ? "error" : "primary"}
                        startIcon={form.has_address ? <DeleteOutlinedIcon /> : <AddIcon />}
                        onClick={() => set("has_address", !form.has_address)}
                      >
                        {form.has_address ? "Remove" : "Add address"}
                      </Button>
                    }
                  >
                    {form.has_address ? (
                      <Grid>
                        <Field label="Street" required span={2}>
                          <Input placeholder="House number and street" required value={form.current_address.street}
                            onChange={(e) => setAddress("street", e.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
                        </Field>
                        <Field label="Landmark">
                          <Input placeholder="Near…" value={form.current_address.landmark}
                            onChange={(e) => setAddress("landmark", e.target.value)} slotProps={{ htmlInput: { maxLength: 150 } }} />
                        </Field>
                        <Field label="City" required>
                          <Input placeholder="Enter city" required value={form.current_address.city}
                            onChange={(e) => setAddress("city", e.target.value)} slotProps={{ htmlInput: { maxLength: 100 } }} />
                        </Field>
                        <Field label="State" required>
                          <Input
                            select
                            value={form.current_address.state}
                            onChange={(e) => setAddress("state", e.target.value)}
                            slotProps={{
                              select: {
                                displayEmpty: true,
                                renderValue: (v) => (v ? stateName(v) : <Box component="span" sx={{ color: "text.disabled" }}>Select state</Box>),
                              },
                            }}
                          >
                            {stateOptions.map((o) => (
                              <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
                            ))}
                          </Input>
                        </Field>
                        <Field label="ZIP code" required hint="12345 or 12345-6789">
                          <Input placeholder="12345" required value={form.current_address.zip_code}
                            onChange={(e) => setAddress("zip_code", e.target.value)}
                            slotProps={{ htmlInput: { pattern: "[0-9]{5}(-[0-9]{4})?" } }} />
                        </Field>
                      </Grid>
                    ) : (
                      <Typography sx={{ fontSize: 14, color: "text.secondary" }}>No address added.</Typography>
                    )}
                  </Section>

                  <Section
                    title="Education"
                    subtitle="Degrees the consultant holds."
                    action={
                      <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={form.education.length >= 15}
                        onClick={() => set("education", [...form.education, { ...emptyEducation }])}>
                        Add education
                      </Button>
                    }
                  >
                    {form.education.length === 0 ? (
                      <Typography sx={{ fontSize: 14, color: "text.secondary" }}>No education added.</Typography>
                    ) : (
                      <Stack spacing={2}>
                        {form.education.map((item, index) => (
                          <Box key={index} sx={{ p: 2, borderRadius: "8px", bgcolor: "#f9fafb", border: `1px solid ${BORDER}` }}>
                            <Stack direction="row" sx={{ mb: 1.5, alignItems: "center", justifyContent: "space-between" }}>
                              <Typography sx={{ fontWeight: 700, fontSize: 13, color: "#334155" }}>Education {index + 1}</Typography>
                              <IconButton size="small" aria-label="Remove education"
                                onClick={() => set("education", form.education.filter((_, i) => i !== index))}>
                                <DeleteOutlinedIcon fontSize="small" />
                              </IconButton>
                            </Stack>
                            <Box
                              sx={{
                                display: "grid",
                                columnGap: 2,
                                rowGap: 2,
                                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "160px minmax(0, 1fr) minmax(0, 1fr) 140px" },
                              }}
                            >
                              <Field label="Degree" required>
                                <Input select value={item.degree_type} onChange={(e) => setEducation(index, "degree_type", e.target.value)}>
                                  <MenuItem value="bachelors">Bachelors</MenuItem>
                                  <MenuItem value="masters">Masters</MenuItem>
                                  <MenuItem value="other">Other</MenuItem>
                                </Input>
                              </Field>
                              <Field label="University" required>
                                <Input placeholder="University name" required value={item.university_name}
                                  onChange={(e) => setEducation(index, "university_name", e.target.value)}
                                  slotProps={{ htmlInput: { maxLength: 200 } }} />
                              </Field>
                              <Field label="Specialization" required>
                                <Input placeholder="Computer science…" required value={item.specialization}
                                  onChange={(e) => setEducation(index, "specialization", e.target.value)}
                                  slotProps={{ htmlInput: { maxLength: 150 } }} />
                              </Field>
                              <Field label="Graduation year" required>
                                <Input type="number" placeholder="2024" required value={item.graduation_year}
                                  onChange={(e) => setEducation(index, "graduation_year", e.target.value)}
                                  slotProps={{ htmlInput: { min: 1900, max: 2100 } }} />
                              </Field>
                            </Box>
                          </Box>
                        ))}
                      </Stack>
                    )}
                  </Section>
                </>
              )}

              {step === 3 && (
                <Section title="Documents"
                  subtitle="Resume and supporting documents. PDF only, up to 5 MB each. You can also add them later.">
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInputRef.current?.click()}
                    sx={{
                      border: "2px dashed #cbd5e1",
                      borderRadius: "8px",
                      py: 5,
                      px: 2,
                      textAlign: "center",
                      cursor: "pointer",
                      bgcolor: "#f8fafc",
                      transition: "all 0.15s",
                      "&:hover": { borderColor: "primary.main", bgcolor: "#eff6ff" },
                    }}
                  >
                    <Box sx={{ width: 56, height: 56, borderRadius: "50%", bgcolor: "#dbeafe", color: "primary.main", display: "grid", placeItems: "center", mx: "auto" }}>
                      <UploadFileOutlinedIcon />
                    </Box>
                    <Typography sx={{ fontWeight: 700, mt: 1.5 }}>Click to choose PDF files</Typography>
                    <Typography sx={{ fontSize: 13, color: "text.secondary" }}>Resume, EAD, I-94, visa copies</Typography>
                    <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={addFiles} />
                  </Box>

                  {files.length > 0 && (
                    <Stack spacing={1} sx={{ mt: 2 }}>
                      {files.map((file, index) => (
                        <Stack key={`${file.name}-${index}`} direction="row" spacing={1.5}
                          sx={{ px: 2, py: 1.25, border: `1px solid ${BORDER}`, borderRadius: "8px", alignItems: "center", bgcolor: "#fff" }}>
                          <PictureAsPdfOutlinedIcon color="error" />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography noWrap sx={{ fontWeight: 600, fontSize: 14 }}>{file.name}</Typography>
                            <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{formatSize(file.size)}</Typography>
                          </Box>
                          <IconButton size="small" aria-label={`Remove ${file.name}`}
                            onClick={() => setFiles(files.filter((_, i) => i !== index))}>
                            <DeleteOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </Stack>
                  )}
                </Section>
              )}
            </Box>

            {/* Footer */}
            <Stack
              direction="row"
              spacing={1}
              sx={{ px: { xs: 2, md: 4 }, py: 1.75, borderTop: `1px solid ${BORDER}`, bgcolor: "#f9fafb", alignItems: "center" }}
            >
              <Button onClick={onClose} disabled={saving} color="inherit">Cancel</Button>
              <Box sx={{ flex: 1 }} />
              {step > 0 && (
                <Button variant="outlined" onClick={back} disabled={saving}>Back</Button>
              )}
              <Button type="submit" variant="contained" disabled={saving} sx={{ minWidth: 120 }}>
                {isLastStep ? (isEdit ? "Save changes" : "Submit") : "Next"}
              </Button>
            </Stack>
          </Box>
        </Box>
      </Box>

      {/* Loading indicator while saving */}
      <Backdrop
        open={saving}
        sx={{ zIndex: (t) => t.zIndex.modal + 1, bgcolor: "rgba(255,255,255,0.85)", flexDirection: "column", gap: 2 }}
      >
        <CircularProgress />
        <Typography sx={{ fontWeight: 600 }}>
          {isEdit ? "Saving changes…" : "Adding consultant…"}
        </Typography>
      </Backdrop>
    </Dialog>
  );
}