import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import SearchIcon from "@mui/icons-material/Search";

import { addListItem, getListItems, MARKETING_LISTS } from "../../marketingApi";
import { BORDER, TEXT_MUTED } from "./shared";

const LIST_IDS = Object.keys(MARKETING_LISTS);

function ListPanel({ token, list, onNotice }) {
  const meta = MARKETING_LISTS[list];
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null); // { severity, text }

  useEffect(() => {
    let active = true;
    setItems(null);
    getListItems(token, list, { limit: 2000 })
      .then((data) => active && setItems(data))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token, list]);

  async function add(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setResult(null);
    try {
      const item = await addListItem(token, list, trimmed);
      setItems((current) => [...(current ?? []), { id: item.id, name: item.name }].sort((a, b) => a.name.localeCompare(b.name)));
      setName("");
      setResult({ severity: "success", text: item.message });
      onNotice?.(item.message);
    } catch (err) {
      setResult({ severity: err.status === 409 ? "warning" : "error", text: err.message });
    } finally {
      setSaving(false);
    }
  }

  const key = (t) => t.replace(/\s+/g, "").toLowerCase();
  const shown = (items ?? []).filter((i) => key(i.name).includes(key(search)));

  return (
    <Stack spacing={2} sx={{ pt: 1 }}>
      <Box component="form" onSubmit={add}>
        <Stack direction="row" spacing={1.25}>
          <TextField
            size="small"
            fullWidth
            label={`New ${meta.label.toLowerCase()}`}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setResult(null);
            }}
            slotProps={{ htmlInput: { maxLength: 150 } }}
          />
          <Button type="submit" variant="contained" disabled={!name.trim() || saving} sx={{ flexShrink: 0 }}>
            {saving ? "Adding…" : "Add"}
          </Button>
        </Stack>
        <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED, mt: 0.5 }}>
          Duplicates are blocked — “Java Script” and “javascript” count as the same name.
        </Typography>
      </Box>
      {result && <Alert severity={result.severity}>{result.text}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}

      <TextField
        size="small"
        placeholder={`Search ${meta.plural.toLowerCase()}`}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        slotProps={{
          htmlInput: { "aria-label": `Search ${meta.plural.toLowerCase()}` },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
      <Box sx={{ border: `1px solid ${BORDER}`, borderRadius: "8px", height: 300, overflowY: "auto" }}>
        {!items && !error && (
          <Box sx={{ display: "grid", placeItems: "center", height: "100%" }}>
            <CircularProgress size={24} />
          </Box>
        )}
        {items && shown.length === 0 && (
          <Typography sx={{ p: 2, color: TEXT_MUTED, fontSize: 14 }}>
            {items.length ? "No matches" : `No ${meta.plural.toLowerCase()} yet`}
          </Typography>
        )}
        {shown.map((i) => (
          <Stack key={i.id} direction="row" sx={{ px: 2, py: 1, borderBottom: `1px solid ${BORDER}`, "&:last-child": { borderBottom: 0 } }}>
            <Typography sx={{ flex: 1, fontSize: 14 }}>{i.name}</Typography>
            <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>#{i.id}</Typography>
          </Stack>
        ))}
      </Box>
      {items && (
        <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>
          {items.length} {items.length === 1 ? meta.label.toLowerCase() : meta.plural.toLowerCase()}
        </Typography>
      )}
    </Stack>
  );
}

export default function ManageListsDialog({ open, session, onClose, onNotice }) {
  const [list, setList] = useState(LIST_IDS[0]);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pr: 6, fontWeight: 700 }}>
        Skills, clients and vendors
        <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>Shared lists used on every submission</Typography>
        <IconButton aria-label="Close" onClick={onClose} sx={{ position: "absolute", right: 12, top: 12 }}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <Box sx={{ borderBottom: `1px solid ${BORDER}`, px: 2 }}>
        <Tabs value={list} onChange={(_e, v) => setList(v)} variant="scrollable" scrollButtons="auto">
          {LIST_IDS.map((id) => (
            <Tab key={id} value={id} label={MARKETING_LISTS[id].plural} sx={{ textTransform: "none", fontWeight: 600, minWidth: 0 }} />
          ))}
        </Tabs>
      </Box>
      <DialogContent>
        {open && <ListPanel key={list} token={session.token} list={list} onNotice={onNotice} />}
      </DialogContent>
    </Dialog>
  );
}