import { useEffect, useState } from "react";
import {
  Box,
  ButtonBase,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import WorkOutlinedIcon from "@mui/icons-material/WorkOutlined";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import LogoutIcon from "@mui/icons-material/Logout";
import LockResetOutlinedIcon from "@mui/icons-material/LockResetOutlined";

import UsersPage from "./UsersPage";
import RecruitingPage from "./RecruitingPage";
import InterviewsPage from "./InterviewsPage";
import SubmissionsPage from "./SubmissionsPage";
import ChangePasswordForm from "../components/account/ChangePasswordForm";

const MARKETER = "Bench Sales Marketer";
const BORDER = "#e2e8f0";

// Which tabs each role sees, in display order.
function tabsFor(user) {
  const roles = user.roles;
  const has = (role) => roles.includes(role);
  const can = (permission) => (user.permissions ?? []).includes(permission);
  const tabs = [];

  if (can("employees.view")) tabs.push({ id: "users", label: "Employees" });

  if (has("Super Admin") || has("Manager") || has("Recruiter")) {
    tabs.push({ id: "recruiting", label: "Recruiting" });
  } else if (has(MARKETER)) {
    tabs.push({ id: "recruiting", label: "Hotlist" });
  }

  if (has("Super Admin") || has("Manager") || has(MARKETER)) {
    tabs.push({ id: "interviews", label: "Interviews" });
  }

  // Everyone sees the tab; roles without access (e.g. Recruiter) get a
  // "you don't have access" message inside it.
  tabs.push({ id: "submissions", label: "Submissions" });

  return tabs;
}

function tabFromHash(tabs) {
  const id = window.location.hash.replace("#", "");
  return tabs.some((t) => t.id === id) ? id : tabs[0]?.id;
}

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export default function Dashboard({ session, onSignOut, onSessionChange }) {
  const tabs = tabsFor(session.user);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [tab, setTab] = useState(() => tabFromHash(tabs));
  const [menuAnchor, setMenuAnchor] = useState(null);

  // Keep the open tab in the address bar so a page refresh stays on it.
  useEffect(() => {
    if (tab) window.history.replaceState(null, "", `#${tab}`);
  }, [tab]);

  const roleLabel = session.role === MARKETER ? "Marketer" : session.role;

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "#f2f4f7" }}>
      {/* App bar: logo, tabs and user menu in one row */}
      <Box
        component="header"
        sx={{ bgcolor: "#fff", borderBottom: `1px solid ${BORDER}`, position: "sticky", top: 0, zIndex: 10 }}
      >
        <Stack
          direction="row"
          spacing={{ xs: 1, md: 4 }}
          sx={{ maxWidth: 1320, mx: "auto", px: { xs: 1.5, md: 3 }, height: 64, alignItems: "center" }}
        >
          {/* Logo */}
          <Stack direction="row" spacing={1.25} sx={{ alignItems: "center", flexShrink: 0 }}>
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: "8px",
                bgcolor: "primary.main",
                color: "#fff",
                display: "grid",
                placeItems: "center",
              }}
            >
              <WorkOutlinedIcon sx={{ fontSize: 19 }} />
            </Box>
            <Typography
              sx={{ fontWeight: 800, fontSize: 18, color: "#101828", letterSpacing: -0.2, display: { xs: "none", sm: "block" } }}
            >
              TalentWorkspace
            </Typography>
          </Stack>

          {/* Tabs */}
          <Box sx={{ flex: 1, minWidth: 0, alignSelf: "stretch", display: "flex" }}>
            <Tabs
              value={tab}
              onChange={(_e, value) => setTab(value)}
              variant="scrollable"
              scrollButtons={false}
              sx={{
                minHeight: 64,
                "& .MuiTabs-flexContainer": { height: 64 },
                "& .MuiTabs-indicator": { height: 3, borderRadius: "3px 3px 0 0" },
                "& .MuiTab-root": {
                  minHeight: 64,
                  minWidth: 0,
                  px: { xs: 1.25, md: 2 },
                  textTransform: "none",
                  fontWeight: 600,
                  fontSize: 14.5,
                  color: "#475467",
                },
                "& .MuiTab-root.Mui-selected": { color: "primary.main" },
              }}
            >
              {tabs.map((t) => (
                <Tab key={t.id} value={t.id} label={t.label} disableRipple />
              ))}
            </Tabs>
          </Box>

          {/* User menu */}
          <ButtonBase
            onClick={(e) => setMenuAnchor(e.currentTarget)}
            aria-haspopup="menu"
            aria-expanded={Boolean(menuAnchor)}
            aria-label={`Account menu for ${session.user.full_name}`}
            sx={{
              flexShrink: 0,
              borderRadius: "8px",
              px: 1,
              py: 0.75,
              gap: 1.25,
              "&:hover": { bgcolor: "#f9fafb" },
              "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main" },
            }}
          >
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: "50%",
                bgcolor: "#eff6ff",
                color: "primary.main",
                fontWeight: 700,
                fontSize: 14,
                display: "grid",
                placeItems: "center",
              }}
            >
              {initials(session.user.full_name)}
            </Box>
            <Box sx={{ textAlign: "left", display: { xs: "none", md: "block" } }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, color: "#101828", lineHeight: 1.3 }}>
                {session.user.full_name}
              </Typography>
              <Typography sx={{ fontSize: 12.5, color: "#667085", lineHeight: 1.3 }}>{roleLabel}</Typography>
            </Box>
            <KeyboardArrowDownIcon sx={{ fontSize: 20, color: "#667085" }} />
          </ButtonBase>

          <Menu
            anchorEl={menuAnchor}
            open={Boolean(menuAnchor)}
            onClose={() => setMenuAnchor(null)}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
            slotProps={{ paper: { sx: { mt: 1, minWidth: 240, borderRadius: "8px", border: `1px solid ${BORDER}` } } }}
          >
            <Box sx={{ px: 2, py: 1.25 }}>
              <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{session.user.full_name}</Typography>
              <Typography sx={{ fontSize: 13, color: "#667085" }}>{session.user.email}</Typography>
              <Typography sx={{ fontSize: 12.5, color: "#667085", mt: 0.25 }}>{roleLabel}</Typography>
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                setPasswordOpen(true);
              }}
              sx={{ fontSize: 14, py: 1.25 }}
            >
              <ListItemIcon>
                <LockResetOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Change password
            </MenuItem>
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                onSignOut();
              }}
              sx={{ fontSize: 14, py: 1.25 }}
            >
              <ListItemIcon>
                <LogoutIcon fontSize="small" />
              </ListItemIcon>
              Sign out
            </MenuItem>
          </Menu>
        </Stack>
      </Box>

      <Dialog open={passwordOpen} onClose={() => setPasswordOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>
          Change password
          <Typography sx={{ fontSize: 13, color: "#667085" }}>You will stay signed in here; other browsers are signed out.</Typography>
        </DialogTitle>
        <DialogContent>
          {passwordOpen && (
            <Box sx={{ pt: 1 }}>
              <ChangePasswordForm
                session={session}
                onCancel={() => setPasswordOpen(false)}
                onChanged={(result) => {
                  setPasswordOpen(false);
                  onSessionChange(result);
                }}
              />
            </Box>
          )}
        </DialogContent>
      </Dialog>

      <Box component="main" sx={{ maxWidth: 1320, mx: "auto", px: { xs: 1.5, md: 3 }, py: { xs: 2, md: 3 } }}>
        {tab === "users" && <UsersPage session={session} />}
        {tab === "recruiting" && <RecruitingPage session={session} />}
        {tab === "interviews" && <InterviewsPage session={session} />}
        {tab === "submissions" && <SubmissionsPage session={session} />}
        {!tab && (
          <Typography color="text.secondary">
            Your account has no screens assigned yet. Ask a Super Admin to check your role.
          </Typography>
        )}
      </Box>
    </Box>
  );
}