import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import PersonOutlinedIcon from "@mui/icons-material/PersonOutlined";
import PhoneOutlinedIcon from "@mui/icons-material/PhoneOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";
import SendOutlinedIcon from "@mui/icons-material/SendOutlined";
import StarIcon from "@mui/icons-material/Star";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import UploadFileOutlinedIcon from "@mui/icons-material/UploadFileOutlined";

import { getConsultant, getDocuments, uploadDocument } from "../api";

const BORDER = "#e2e8f0";
const TEXT_DARK = "#101828";
const TEXT_MUTED = "#667085";

// The API sends UTC times without a timezone marker; treat them as UTC.
export const parseApiDateTime = (value) =>
  new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);

const formatDate = (value) =>
  value ? new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString() : "";
const formatDateTime = (value) => (value ? parseApiDateTime(value).toLocaleString() : "");
const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const SECTIONS = [
  { id: "details", label: "Consultant details", description: "Personal, work and location information.", icon: PersonOutlinedIcon },
  { id: "education", label: "Education", description: "Degrees and universities.", icon: SchoolOutlinedIcon },
  { id: "documents", label: "Documents", description: "Resume and supporting files.", icon: FolderOutlinedIcon },
  { id: "submissions", label: "Submissions", description: "Jobs this consultant was submitted to.", icon: SendOutlinedIcon },
];

// ---------- Layout pieces ----------

// A titled group, separated from the next one by a thin line.
function Section({ title, subtitle, action, children }) {
  return (
    <Box className="detail-section">
      <Stack direction="row" spacing={2} sx={{ mb: 2.25, alignItems: "flex-start" }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15, color: TEXT_DARK }}>{title}</Typography>
          {subtitle && <Typography sx={{ fontSize: 13, color: TEXT_MUTED, mt: 0.25 }}>{subtitle}</Typography>}
        </Box>
        {action}
      </Stack>
      {children}
    </Box>
  );
}

// 1 column on phones, 2 on tablets, 3 on laptops and bigger.
function InfoGrid({ children }) {
  return (
    <Box
      component="dl"
      sx={{
        m: 0,
        display: "grid",
        columnGap: 3,
        rowGap: 2.5,
        gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
      }}
    >
      {children}
    </Box>
  );
}

// Read-only label and value.
function Info({ label, value, span = 1 }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <Box sx={{ gridColumn: { xs: "auto", sm: `span ${Math.min(span, 2)}`, md: `span ${span}` }, minWidth: 0 }}>
      <Typography component="dt" sx={{ fontSize: 12.5, fontWeight: 600, color: TEXT_MUTED, mb: 0.5 }}>
        {label}
      </Typography>
      <Typography component="dd" sx={{ m: 0, fontSize: 14, color: empty ? "#98a2b3" : TEXT_DARK, wordBreak: "break-word" }}>
        {empty ? "Not provided" : value}
      </Typography>
    </Box>
  );
}

const headCellSx = { bgcolor: "#f9fafb", fontWeight: 600, fontSize: 12.5, color: TEXT_MUTED, borderColor: BORDER };
const bodyCellSx = { fontSize: 14, borderColor: BORDER };

function EmptyState({ icon: Icon, title, text }) {
  return (
    <Box sx={{ py: 7, textAlign: "center" }}>
      <Box sx={{ width: 48, height: 48, borderRadius: "50%", bgcolor: "#f2f4f7", color: TEXT_MUTED, display: "grid", placeItems: "center", mx: "auto", mb: 1.5 }}>
        <Icon />
      </Box>
      <Typography sx={{ fontWeight: 600, color: TEXT_DARK }}>{title}</Typography>
      <Typography sx={{ fontSize: 13.5, color: TEXT_MUTED }}>{text}</Typography>
    </Box>
  );
}

const initials = (c) => `${c.first_name?.[0] ?? ""}${c.last_name?.[0] ?? ""}`.toUpperCase();

export default function ConsultantDetails({
  open,
  token,
  consultantId,
  lookups,
  canEdit,
  reloadKey,
  onEdit,
  onToggleHotlist,
  onClose,
}) {
  const [section, setSection] = useState("details");
  const [consultant, setConsultant] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [docError, setDocError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const loadDocuments = useCallback(async () => {
    try {
      setDocuments(await getDocuments(token, consultantId));
    } catch (err) {
      setDocError(err.message);
    }
  }, [token, consultantId]);

  useEffect(() => {
    if (!open || !consultantId) return;
    let active = true;
    setLoading(true);
    setError("");
    getConsultant(token, consultantId)
      .then((data) => active && setConsultant(data))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    loadDocuments();
    return () => {
      active = false;
    };
  }, [open, consultantId, token, reloadKey, loadDocuments]);

  useEffect(() => {
    if (open) {
      setSection("details");
      setDocError("");
    } else {
      setConsultant(null);
      setDocuments([]);
    }
  }, [open, consultantId]);

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setDocError("Choose a PDF file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setDocError("PDF must be 5 MB or smaller.");
      return;
    }
    setUploading(true);
    setDocError("");
    try {
      await uploadDocument(token, consultantId, file);
      await loadDocuments();
    } catch (err) {
      setDocError(err.message);
    } finally {
      setUploading(false);
    }
  }

  const c = consultant;
  const name = c ? [c.first_name, c.middle_name, c.last_name].filter(Boolean).join(" ") : "";
  const skill = c && lookups.skills.find((s) => s.id === c.skill_id)?.name;
  const workAuth = c && lookups.workAuthorizations.find((w) => w.id === c.work_authorization_id)?.name;
  const stateName = (code) => lookups.states.find((s) => s.code === code)?.name ?? code;
  const address = c?.current_address;
  const current = SECTIONS.find((s) => s.id === section);
  const priorityColor = c?.priority === "High" ? "error" : c?.priority === "Low" ? "default" : "primary";

  return (
    <Dialog fullScreen open={open} onClose={onClose} slotProps={{ paper: { sx: { bgcolor: "#f2f4f7" } } }}>
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        {/* Top bar */}
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ px: { xs: 2, md: 3 }, minHeight: 60, flexShrink: 0, bgcolor: "#fff", borderBottom: `1px solid ${BORDER}`, alignItems: "center" }}
        >
          <Box sx={{ flex: 1, minWidth: 0, py: 1 }}>
            <Typography sx={{ fontSize: 12, color: TEXT_MUTED }}>Recruiting / Consultants</Typography>
            <Typography noWrap sx={{ fontWeight: 700, fontSize: 17, color: TEXT_DARK, lineHeight: 1.3 }}>
              {c ? `${name} · ID ${c.consultant_id}` : "Consultant details"}
            </Typography>
          </Box>
          {c && canEdit && (
            <>
              <Button
                variant="outlined"
                size="small"
                startIcon={c.is_hotlisted ? <StarIcon sx={{ color: "warning.main" }} /> : <StarBorderIcon />}
                onClick={() => onToggleHotlist(c)}
                sx={{ display: { xs: "none", sm: "inline-flex" } }}
              >
                {c.is_hotlisted ? "Remove from hotlist" : "Add to hotlist"}
              </Button>
              <Button variant="contained" size="small" startIcon={<EditOutlinedIcon />} onClick={() => onEdit(c)}>
                Edit
              </Button>
            </>
          )}
          <IconButton aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </Stack>

        {loading && !c && (
          <Box sx={{ flex: 1, display: "grid", placeItems: "center" }}>
            <CircularProgress />
          </Box>
        )}

        {error && (
          <Box sx={{ p: 3 }}>
            <Alert severity="error">{error}</Alert>
          </Box>
        )}

        {c && (
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              gap: { xs: 0, md: 3 },
              p: { xs: 0, md: 3 },
              maxWidth: 1320,
              width: "100%",
              mx: "auto",
              overflowY: { xs: "auto", md: "visible" },
            }}
          >
            {/* Left: profile + section menu */}
            <Box
              sx={{
                width: { xs: "100%", md: 300 },
                flexShrink: 0,
                bgcolor: "#fff",
                border: { xs: "none", md: `1px solid ${BORDER}` },
                borderBottom: `1px solid ${BORDER}`,
                borderRadius: { xs: 0, md: "8px" },
                alignSelf: "flex-start",
              }}
            >
              <Box sx={{ p: 2.5, textAlign: "center", borderBottom: `1px solid ${BORDER}` }}>
                <Box
                  sx={{
                    width: 64,
                    height: 64,
                    borderRadius: "50%",
                    bgcolor: "#eff6ff",
                    color: "primary.main",
                    fontWeight: 700,
                    fontSize: 22,
                    display: "grid",
                    placeItems: "center",
                    mx: "auto",
                    mb: 1.25,
                  }}
                >
                  {initials(c)}
                </Box>
                <Typography sx={{ fontWeight: 700, fontSize: 16, color: TEXT_DARK }}>{name}</Typography>
                <Typography sx={{ fontSize: 13, color: TEXT_MUTED }}>
                  {skill || "No skill set"} · ID {c.consultant_id}
                </Typography>
                <Stack direction="row" spacing={0.75} sx={{ justifyContent: "center", mt: 1.25, flexWrap: "wrap", rowGap: 0.75 }}>
                  <Chip
                    size="small"
                    label={c.is_hotlisted ? "Hotlisted" : "Available"}
                    color={c.is_hotlisted ? "warning" : "success"}
                    variant="outlined"
                  />
                  <Chip size="small" label={`${c.priority} priority`} color={priorityColor} variant="outlined" />
                </Stack>
              </Box>

              <Stack spacing={1.25} sx={{ px: 2.5, py: 2, borderBottom: `1px solid ${BORDER}` }}>
                <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", minWidth: 0 }}>
                  <EmailOutlinedIcon sx={{ fontSize: 18, color: TEXT_MUTED }} />
                  <Typography noWrap component="a" href={`mailto:${c.email}`}
                    sx={{ fontSize: 13.5, color: TEXT_DARK, textDecoration: "none", "&:hover": { color: "primary.main" } }}>
                    {c.email}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
                  <PhoneOutlinedIcon sx={{ fontSize: 18, color: TEXT_MUTED }} />
                  <Typography component="a" href={`tel:${c.primary_contact_number}`}
                    sx={{ fontSize: 13.5, color: TEXT_DARK, textDecoration: "none", "&:hover": { color: "primary.main" } }}>
                    {c.primary_contact_number}
                  </Typography>
                </Stack>
              </Stack>

              <Box component="nav" aria-label="Consultant sections" sx={{ p: 1.5, display: "flex", flexDirection: { xs: "row", md: "column" }, gap: 0.5, overflowX: { xs: "auto", md: "visible" } }}>
                {SECTIONS.map((s) => {
                  const active = s.id === section;
                  const Icon = s.icon;
                  return (
                    <Box
                      key={s.id}
                      component="button"
                      type="button"
                      onClick={() => setSection(s.id)}
                      aria-current={active ? "page" : undefined}
                      sx={{
                        all: "unset",
                        boxSizing: "border-box",
                        display: "flex",
                        gap: 1.25,
                        alignItems: "center",
                        px: 1.25,
                        py: 1,
                        borderRadius: "6px",
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                        color: active ? "primary.main" : TEXT_DARK,
                        bgcolor: active ? "#eff6ff" : "transparent",
                        "&:hover": { bgcolor: active ? "#eff6ff" : "#f9fafb" },
                        "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
                      }}
                    >
                      <Icon sx={{ fontSize: 19, color: active ? "primary.main" : TEXT_MUTED }} />
                      <Typography sx={{ fontSize: 14, fontWeight: 600, flex: 1 }}>{s.label}</Typography>
                      {s.id === "documents" && (
                        <Box sx={{ fontSize: 12, fontWeight: 700, px: 0.9, borderRadius: 5, bgcolor: active ? "#dbeafe" : "#f2f4f7", color: active ? "primary.main" : TEXT_MUTED }}>
                          {documents.length}
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {/* Right: selected section */}
            <Box
              sx={{
                flex: 1,
                minWidth: 0,
                display: "flex",
                flexDirection: "column",
                bgcolor: "#fff",
                border: { xs: "none", md: `1px solid ${BORDER}` },
                borderRadius: { xs: 0, md: "8px" },
                overflow: { md: "hidden" },
              }}
            >
              <Box sx={{ px: { xs: 2, md: 4 }, pt: 3, pb: 2.5, borderBottom: `1px solid ${BORDER}` }}>
                <Typography sx={{ fontSize: 20, fontWeight: 700, color: TEXT_DARK }}>{current.label}</Typography>
                <Typography sx={{ fontSize: 14, color: TEXT_MUTED }}>{current.description}</Typography>
              </Box>

              <Box
                sx={{
                  flex: 1,
                  overflowY: { md: "auto" },
                  px: { xs: 2, md: 4 },
                  py: 3,
                  "& .detail-section + .detail-section": { borderTop: `1px solid ${BORDER}`, pt: 3, mt: 3 },
                }}
              >
                {section === "details" && (
                  <>
                    <Section title="Basic information">
                      <InfoGrid>
                        <Info label="Consultant ID" value={c.consultant_id} />
                        <Info label="Full name" value={name} />
                        <Info label="Date of birth" value={formatDate(c.date_of_birth)} />
                        <Info label="Priority" value={c.priority} />
                        <Info label="Hotlist" value={c.is_hotlisted ? "Yes" : "No"} />
                        <Info label="Added on" value={formatDateTime(c.created_at)} />
                      </InfoGrid>
                    </Section>

                    <Section title="Contact information">
                      <InfoGrid>
                        <Info label="Email ID" value={c.email} />
                        <Info label="Phone (mobile)" value={c.primary_contact_number} />
                        <Info label="Phone (secondary)" value={c.secondary_contact_number} />
                      </InfoGrid>
                    </Section>

                    <Section title="Work and visa">
                      <InfoGrid>
                        <Info label="Skill" value={skill} />
                        <Info label="Work authorization" value={workAuth} />
                        <Info label="Pay rate" value={c.pay_rate != null ? `$${Number(c.pay_rate).toFixed(2)}/hr` : ""} />
                        <Info label="Marketing location" value={c.marketing_location} />
                        <Info label="US entry date" value={formatDate(c.us_entry_date)} />
                        <Info label="Visa expiration" value={formatDate(c.visa_expiration_date)} />
                      </InfoGrid>
                    </Section>

                    <Section title="Location and housing">
                      <InfoGrid>
                        <Info label="Preferred states" value={(c.preferred_states ?? []).map(stateName).join(", ")} />
                        <Info label="Driving licence state" value={c.current_dl_state && stateName(c.current_dl_state)} />
                        <Info label="Open to relocate" value={c.open_to_relocate ? "Yes" : "No"} />
                        <Info label="Residing in guest house" value={c.residing_in_guest_house ? "Yes" : "No"} />
                        {c.residing_in_guest_house && (
                          <Info label="Guest house move-in date" value={formatDate(c.guest_house_move_in_date)} />
                        )}
                      </InfoGrid>
                    </Section>

                    <Section title="Current address">
                      {address ? (
                        <InfoGrid>
                          <Info label="Street" value={address.street} span={2} />
                          <Info label="Landmark" value={address.landmark} />
                          <Info label="City" value={address.city} />
                          <Info label="State" value={stateName(address.state)} />
                          <Info label="ZIP code" value={address.zip_code} />
                        </InfoGrid>
                      ) : (
                        <Typography sx={{ fontSize: 14, color: "#98a2b3" }}>No address added.</Typography>
                      )}
                    </Section>
                  </>
                )}

                {section === "education" &&
                  ((c.education ?? []).length === 0 ? (
                    <EmptyState icon={SchoolOutlinedIcon} title="No education added" text="Use Edit to add degrees." />
                  ) : (
                    <TableContainer sx={{ border: `1px solid ${BORDER}`, borderRadius: "8px" }}>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            <TableCell sx={headCellSx}>Degree</TableCell>
                            <TableCell sx={headCellSx}>University</TableCell>
                            <TableCell sx={headCellSx}>Specialization</TableCell>
                            <TableCell sx={headCellSx}>Graduation year</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {c.education.map((e, i) => (
                            <TableRow key={i} sx={{ "&:last-child td": { border: 0 } }}>
                              <TableCell sx={{ ...bodyCellSx, textTransform: "capitalize" }}>{e.degree_type}</TableCell>
                              <TableCell sx={bodyCellSx}>{e.university_name}</TableCell>
                              <TableCell sx={bodyCellSx}>{e.specialization}</TableCell>
                              <TableCell sx={bodyCellSx}>{e.graduation_year}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ))}

                {section === "documents" && (
                  <Section
                    title={`${documents.length} ${documents.length === 1 ? "document" : "documents"}`}
                    subtitle="PDF only, up to 5 MB each."
                    action={
                      canEdit && (
                        <>
                          <Button variant="outlined" size="small" startIcon={<UploadFileOutlinedIcon />}
                            onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                            {uploading ? "Uploading…" : "Add document"}
                          </Button>
                          <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" hidden onChange={handleUpload} />
                        </>
                      )
                    }
                  >
                    {docError && (
                      <Alert severity="error" sx={{ mb: 2 }} onClose={() => setDocError("")}>{docError}</Alert>
                    )}
                    {documents.length === 0 ? (
                      <EmptyState icon={FolderOutlinedIcon} title="No documents yet" text="Upload the resume and supporting documents here." />
                    ) : (
                      <TableContainer sx={{ border: `1px solid ${BORDER}`, borderRadius: "8px" }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow>
                              <TableCell sx={headCellSx}>File name</TableCell>
                              <TableCell sx={headCellSx}>Size</TableCell>
                              <TableCell sx={headCellSx}>Upload date</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {documents.map((d) => (
                              <TableRow key={d.document_id} sx={{ "&:last-child td": { border: 0 } }}>
                                <TableCell sx={bodyCellSx}>
                                  <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
                                    <PictureAsPdfOutlinedIcon fontSize="small" color="error" />
                                    <span>{d.file_name}</span>
                                  </Stack>
                                </TableCell>
                                <TableCell sx={bodyCellSx}>{formatSize(d.size_bytes)}</TableCell>
                                <TableCell sx={bodyCellSx}>{formatDateTime(d.uploaded_at)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    )}
                  </Section>
                )}

                {section === "submissions" && (
                  <EmptyState
                    icon={SendOutlinedIcon}
                    title="No submissions yet"
                    text="Submissions will appear here once the submissions module is ready."
                  />
                )}
              </Box>
            </Box>
          </Box>
        )}
      </Box>
    </Dialog>
  );
}