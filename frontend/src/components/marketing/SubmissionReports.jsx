import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  CircularProgress,
  InputAdornment,
  MenuItem,
  Pagination,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";

import { getConsultantStatistics, getDailySubmissionStatistics, getMarketerStatistics } from "../../marketingApi";
import { BORDER, Card, PERIODS, TEXT_DARK, TEXT_MUTED, formatDate } from "./shared";

const headSx = { bgcolor: "#f9fafb", fontWeight: 600, fontSize: 12.5, color: "#475467", whiteSpace: "nowrap" };

function Num({ value, strong }) {
  return (
    <TableCell align="center" sx={{ fontSize: 14, fontWeight: strong && value ? 700 : 400, color: value ? TEXT_DARK : "#98a2b3" }}>
      {value}
    </TableCell>
  );
}

function CountHead() {
  return (
    <>
      <TableCell align="center" sx={headSx}>Sent to vendors</TableCell>
      <TableCell align="center" sx={headSx}>Reached client</TableCell>
    </>
  );
}

function SectionTitle({ title, sub, right }) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ px: 2.5, py: 2, alignItems: { sm: "center" } }}>
      <Box sx={{ flex: 1 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 16 }}>{title}</Typography>
        {sub && <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>{sub}</Typography>}
      </Box>
      {right}
    </Stack>
  );
}

// ---------- Daily bars ----------

function DailyChart({ token, marketerId }) {
  const [range, setRange] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const to = new Date();
    const from = new Date();
    from.setDate(to.getDate() - (range - 1));
    const iso = (d) => d.toLocaleDateString("en-CA");
    setError("");
    getDailySubmissionStatistics(token, { date_from: iso(from), date_to: iso(to), marketer_id: marketerId || undefined })
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token, marketerId, range]);

  const max = useMemo(
    () => Math.max(1, ...(data?.days ?? []).map((d) => Math.max(d.client_submissions, d.profiles_sent))),
    [data],
  );

  return (
    <Card>
      <SectionTitle
        title="Activity per day"
        sub={
          data
            ? `Last ${range} days: ${data.totals.profiles_sent} sent to vendors, ${data.totals.client_submissions} reached the client`
            : "Profiles sent and reaching the client, per day"
        }
        right={
          <ToggleButtonGroup size="small" exclusive value={range} onChange={(_e, v) => v && setRange(v)}>
            {[14, 30, 60].map((n) => (
              <ToggleButton key={n} value={n} sx={{ textTransform: "none", px: 1.5 }}>
                {n} days
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        }
      />
      <Box sx={{ px: 2.5, pb: 2.5 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {!data && !error && (
          <Box sx={{ display: "grid", placeItems: "center", height: 180 }}>
            <CircularProgress size={28} />
          </Box>
        )}
        {data && (
          <>
            <Stack direction="row" spacing={2} sx={{ mb: 1.5 }}>
              <Legend color="#2563eb" label="Reached client" />
              <Legend color="#bfdbfe" label="Sent to vendors" />
            </Stack>
            <Box
              role="img"
              aria-label={`Daily chart: ${data.totals.client_submissions} client submissions and ${data.totals.profiles_sent} profiles sent`}
              sx={{ display: "flex", alignItems: "flex-end", gap: "3px", height: 170, borderBottom: `1px solid ${BORDER}` }}
            >
              {data.days.map((d) => (
                <Tooltip
                  key={d.date}
                  arrow
                  title={`${formatDate(d.date)}: ${d.profiles_sent} sent to vendors, ${d.client_submissions} reached client`}
                >
                  <Box sx={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", gap: "1px", minWidth: 0, cursor: "default" }}>
                    <Box sx={{ flex: 1, bgcolor: "#bfdbfe", borderRadius: "3px 3px 0 0", height: `${(d.profiles_sent / max) * 100}%`, minHeight: d.profiles_sent ? 3 : 0 }} />
                    <Box sx={{ flex: 1, bgcolor: "#2563eb", borderRadius: "3px 3px 0 0", height: `${(d.client_submissions / max) * 100}%`, minHeight: d.client_submissions ? 3 : 0 }} />
                  </Box>
                </Tooltip>
              ))}
            </Box>
            <Stack direction="row" sx={{ justifyContent: "space-between", mt: 0.75 }}>
              <Typography sx={{ fontSize: 12, color: TEXT_MUTED }}>{formatDate(data.date_from)}</Typography>
              <Typography sx={{ fontSize: 12, color: TEXT_MUTED }}>{formatDate(data.date_to)}</Typography>
            </Stack>
          </>
        )}
      </Box>
    </Card>
  );
}

function Legend({ color, label }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
      <Box sx={{ width: 10, height: 10, borderRadius: "2px", bgcolor: color }} />
      <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>{label}</Typography>
    </Stack>
  );
}

// ---------- Marketer table ----------

function MarketerTable({ token, management, period }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);

  useEffect(() => {
    let active = true;
    getMarketerStatistics(token, { include_inactive: management ? includeInactive : undefined })
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token, management, includeInactive]);

  return (
    <Card>
      <SectionTitle
        title={management ? "Marketers" : "My numbers"}
        sub={PERIODS.find((p) => p.id === period).label}
        right={
          management && (
            <ToggleButtonGroup size="small" exclusive value={includeInactive} onChange={(_e, v) => v !== null && setIncludeInactive(v)}>
              <ToggleButton value={false} sx={{ textTransform: "none", px: 1.5 }}>Active</ToggleButton>
              <ToggleButton value={true} sx={{ textTransform: "none", px: 1.5 }}>Include inactive</ToggleButton>
            </ToggleButtonGroup>
          )
        }
      />
      {error && <Alert severity="error" sx={{ mx: 2.5, mb: 2 }}>{error}</Alert>}
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={headSx}>Marketer</TableCell>
              <CountHead />
            </TableRow>
          </TableHead>
          <TableBody>
            {!data && !error && (
              <TableRow>
                <TableCell colSpan={3} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            )}
            {data?.marketers.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} align="center" sx={{ py: 4, color: TEXT_MUTED }}>No marketers yet</TableCell>
              </TableRow>
            )}
            {data?.marketers.map((m) => (
              <TableRow key={m.marketer_id} hover>
                <TableCell sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                  {m.name}
                  {!m.is_active && <Typography component="span" sx={{ fontSize: 12, color: TEXT_MUTED }}> (inactive)</Typography>}
                </TableCell>
                <Num value={m.counts[period].profiles_sent} />
                <Num value={m.counts[period].client_submissions} strong />
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Card>
  );
}

// ---------- Consultant table ----------

const PAGE_SIZE = 10;

function ConsultantTable({ token, marketerId, period }) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("most_submitted");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => setPage(1), [sort, marketerId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    getConsultantStatistics(token, {
      search,
      sort,
      marketer_id: marketerId || undefined,
      offset: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
    })
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [token, search, sort, page, marketerId]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <Card>
      <SectionTitle
        title="Consultants"
        sub={`${PERIODS.find((p) => p.id === period).label} · every hotlisted consultant`}
        right={
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
            <TextField
              size="small"
              placeholder="Search consultant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              slotProps={{
                htmlInput: { "aria-label": "Search consultants" },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon fontSize="small" />
                    </InputAdornment>
                  ),
                },
              }}
              sx={{ width: { sm: 220 } }}
            />
            <TextField select size="small" label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} sx={{ width: { sm: 190 } }}>
              <MenuItem value="most_submitted">Most submitted</MenuItem>
              <MenuItem value="least_submitted">Least submitted</MenuItem>
              <MenuItem value="name">Name</MenuItem>
            </TextField>
          </Stack>
        }
      />
      {error && <Alert severity="error" sx={{ mx: 2.5, mb: 2 }}>{error}</Alert>}
      <TableContainer sx={{ opacity: loading && data ? 0.6 : 1 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={headSx}>Consultant</TableCell>
              <CountHead />
              <TableCell sx={headSx}>Last reached client</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {!data && loading && (
              <TableRow>
                <TableCell colSpan={4} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            )}
            {data?.consultants.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} align="center" sx={{ py: 4, color: TEXT_MUTED }}>No consultants found</TableCell>
              </TableRow>
            )}
            {data?.consultants.map((c) => (
              <TableRow key={c.consultant_id} hover>
                <TableCell>
                  <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                    {c.name}
                    {!c.is_hotlisted && (
                      <Typography component="span" sx={{ fontSize: 12, color: TEXT_MUTED, fontWeight: 400 }}> (not hotlisted)</Typography>
                    )}
                  </Typography>
                  <Typography sx={{ fontSize: 12.5, color: TEXT_MUTED }}>{c.email}</Typography>
                </TableCell>
                <Num value={c.counts[period].profiles_sent} />
                <Num value={c.counts[period].client_submissions} strong />
                <TableCell sx={{ whiteSpace: "nowrap", color: c.last_client_submission ? TEXT_DARK : "#98a2b3" }}>
                  {c.last_client_submission ? formatDate(c.last_client_submission) : "Never"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Stack direction="row" sx={{ px: 2.5, py: 1.5, alignItems: "center", borderTop: `1px solid ${BORDER}` }}>
        <Typography sx={{ flex: 1, fontSize: 13, color: TEXT_MUTED }}>
          {data ? `${data.total} consultant${data.total === 1 ? "" : "s"}` : ""}
        </Typography>
        <Pagination count={pages} page={page} onChange={(_e, p) => setPage(p)} size="small" shape="rounded" color="primary" />
      </Stack>
    </Card>
  );
}

export default function SubmissionReports({ session, management, marketerId }) {
  const [period, setPeriod] = useState("this_month");
  return (
    <Stack spacing={2.5}>
      <DailyChart token={session.token} marketerId={marketerId} />
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
        <Typography sx={{ flex: 1, fontWeight: 700, fontSize: 16 }}>Totals</Typography>
        <ToggleButtonGroup size="small" exclusive value={period} onChange={(_e, v) => v && setPeriod(v)} sx={{ bgcolor: "#fff", flexWrap: "wrap" }}>
          {PERIODS.map((p) => (
            <ToggleButton key={p.id} value={p.id} sx={{ textTransform: "none", px: 1.5 }}>
              {p.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
      {(management ? !marketerId : true) && <MarketerTable token={session.token} management={management} period={period} />}
      <ConsultantTable token={session.token} marketerId={marketerId} period={period} />
    </Stack>
  );
}