// Small pieces shared by the Submissions screens.
import { useEffect, useMemo, useState } from "react";
import { Autocomplete, Box, Chip, CircularProgress, TextField, Typography } from "@mui/material";

import { addListItem, getListItems, MARKETING_LISTS, searchHotlist } from "../../marketingApi";

export const BORDER = "#e2e8f0";
export const TEXT_DARK = "#101828";
export const TEXT_MUTED = "#667085";

export const MANAGEMENT_ROLES = ["Super Admin", "Manager"];
export const MARKETER_ROLE = "Bench Sales Marketer";

export const isManagement = (session) => session.user.roles.some((r) => MANAGEMENT_ROLES.includes(r));
export const canUseSubmissions = (session) =>
  isManagement(session) || session.user.roles.includes(MARKETER_ROLE);

export const STAGES = [
  { id: "vendor", label: "Vendor" },
  { id: "prime_vendor", label: "Prime Vendor" },
  { id: "implementation_partner", label: "Implementation Partner" },
  { id: "client", label: "Client" },
];

// ---------- dates ----------

// "2026-12-09" -> local date without timezone shifts.
export const formatDate = (value) =>
  value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : "—";

// The API sends UTC times without a timezone marker.
export const formatDateTime = (value) => {
  if (!value) return "—";
  const text = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`;
  return new Date(text).toLocaleString();
};

export const todayIso = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

export const formatRate = (rate) => (rate == null ? "—" : `$${Number(rate).toFixed(2)}/hr`);

// ---------- status badge ----------

const OUTCOME_STYLE = {
  in_progress: { color: "#1d4ed8", bg: "#eff6ff", border: "#bfdbfe" },
  approved: { color: "#047857", bg: "#ecfdf5", border: "#a7f3d0" },
  rejected: { color: "#b91c1c", bg: "#fef2f2", border: "#fecaca" },
  withdrawn: { color: "#475467", bg: "#f2f4f7", border: "#d0d5dd" },
};

export function StatusChip({ status, outcome, size = "small" }) {
  const style = OUTCOME_STYLE[outcome] ?? OUTCOME_STYLE.withdrawn;
  return (
    <Chip
      size={size}
      label={status}
      sx={{ color: style.color, bgcolor: style.bg, border: `1px solid ${style.border}`, fontWeight: 600, borderRadius: "6px" }}
    />
  );
}

// ---------- pickers ----------

// Pick a skill / client / vendor / prime vendor / implementation partner,
// or type a new name and choose "Add ..." to create it on the spot.
export function ListPicker({ token, list, value, onChange, required, disabled, label, onAdded, error, helperText }) {
  const meta = MARKETING_LISTS[list];
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  useEffect(() => {
    let active = true;
    getListItems(token, list, { limit: 2000 })
      .then((items) => active && setOptions(items))
      .catch((err) => active && setAddError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, list]);

  const selected = useMemo(() => options.find((o) => o.id === value) ?? null, [options, value]);
  const key = (text) => text.replace(/\s+/g, "").toLowerCase();

  async function addNew(name) {
    setAdding(true);
    setAddError("");
    try {
      const item = await addListItem(token, list, name);
      setOptions((current) => [...current, { id: item.id, name: item.name }]);
      onChange(item.id);
      onAdded?.(item.message);
    } catch (err) {
      // Already exists: select the existing one instead.
      const match = err.status === 409 && /\(id (\d+)\)/.exec(err.message);
      if (match) {
        onChange(Number(match[1]));
        onAdded?.(err.message);
      } else {
        setAddError(err.message);
      }
    } finally {
      setAdding(false);
    }
  }

  return (
    <Autocomplete
      size="small"
      options={options}
      value={selected}
      loading={loading || adding}
      disabled={disabled}
      inputValue={input}
      onInputChange={(_e, text) => setInput(text)}
      getOptionLabel={(o) => o.name}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      filterOptions={(all, state) => {
        const typed = state.inputValue.trim();
        const filtered = all.filter((o) => key(o.name).includes(key(typed)));
        if (typed && !all.some((o) => key(o.name) === key(typed))) {
          filtered.push({ id: "__add__", name: typed, isNew: true });
        }
        return filtered;
      }}
      renderOption={(props, option) => {
        const { key: optionKey, ...rest } = props;
        return (
          <li key={optionKey} {...rest}>
            {option.isNew ? (
              <Typography sx={{ color: "primary.main", fontWeight: 600, fontSize: 14 }}>
                + Add {meta.label.toLowerCase()} “{option.name}”
              </Typography>
            ) : (
              option.name
            )}
          </li>
        );
      }}
      onChange={(_e, option) => {
        if (option?.isNew) addNew(option.name);
        else onChange(option ? option.id : null);
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label ?? meta.label}
          required={required}
          error={Boolean(addError) || error}
          helperText={addError || helperText || " "}
          placeholder={`Search or add a ${meta.label.toLowerCase()}`}
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps?.input,
              endAdornment: (
                <>
                  {(loading || adding) && <CircularProgress size={16} />}
                  {params.slotProps?.input?.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
    />
  );
}

// Pick a hotlisted consultant (searches the server as you type).
export function ConsultantPicker({ token, value, onChange, required, error, helperText }) {
  const [options, setOptions] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      searchHotlist(token, { search: input.includes("·") ? "" : input.trim(), limit: 50 })
        .then((data) => active && setOptions(data.items))
        .catch((err) => active && setLoadError(err.message))
        .finally(() => active && setLoading(false));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [token, input]);

  const all = value && !options.some((o) => o.consultant_id === value.consultant_id) ? [value, ...options] : options;

  return (
    <Autocomplete
      size="small"
      options={all}
      value={value}
      loading={loading}
      filterOptions={(x) => x}
      onInputChange={(_e, text, reason) => reason === "input" && setInput(text)}
      onChange={(_e, option) => onChange(option)}
      getOptionLabel={(o) => `${o.name} · ${o.email}`}
      isOptionEqualToValue={(a, b) => a.consultant_id === b.consultant_id}
      noOptionsText={input ? "No hotlisted consultant matches" : "No hotlisted consultants"}
      renderOption={(props, o) => {
        const { key, ...rest } = props;
        return (
          <li key={key} {...rest}>
            <Box>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{o.name}</Typography>
              <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>
                {o.email}
                {o.skill ? ` · ${o.skill}` : ""}
              </Typography>
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label="Consultant (hotlisted)"
          required={required}
          error={Boolean(loadError) || error}
          helperText={loadError || helperText || "Only hotlisted consultants can be submitted."}
          placeholder="Search by name or email"
        />
      )}
    />
  );
}

// ---------- layout ----------

export function Card({ children, sx }) {
  return (
    <Box sx={{ bgcolor: "#fff", border: `1px solid ${BORDER}`, borderRadius: "8px", ...sx }}>{children}</Box>
  );
}

export function StatCard({ label, value, sub }) {
  return (
    <Card sx={{ p: 2 }}>
      <Typography sx={{ fontSize: 13, color: TEXT_MUTED, fontWeight: 600 }}>{label}</Typography>
      <Typography sx={{ fontSize: 28, fontWeight: 700, color: TEXT_DARK, lineHeight: 1.3 }}>{value ?? "—"}</Typography>
      {sub && <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>{sub}</Typography>}
    </Card>
  );
}

export const PERIODS = [
  { id: "today", label: "Today" },
  { id: "this_week", label: "This week" },
  { id: "this_month", label: "This month" },
  { id: "last_3_months", label: "Last 3 months" },
  { id: "last_6_months", label: "Last 6 months" },
];