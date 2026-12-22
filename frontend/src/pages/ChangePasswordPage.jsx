import { Box, Button, Paper, Stack, Typography } from "@mui/material";
import LockResetOutlinedIcon from "@mui/icons-material/LockResetOutlined";

import ChangePasswordForm from "../components/account/ChangePasswordForm";

/** Shown after the first sign-in (or after an admin reset): the emailed password must be replaced. */
export default function ChangePasswordPage({ session, onChanged, onSignOut }) {
  const firstName = session.user.full_name.split(" ")[0];

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "#f2f4f7", display: "grid", placeItems: "center", p: 2 }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 460, p: { xs: 3, sm: 4 }, borderRadius: "12px", borderColor: "#e2e8f0" }}>
        <Box sx={{ width: 48, height: 48, borderRadius: "50%", bgcolor: "#eff6ff", color: "primary.main", display: "grid", placeItems: "center", mb: 2 }}>
          <LockResetOutlinedIcon />
        </Box>
        <Typography component="h1" sx={{ fontSize: 22, fontWeight: 700, mb: 0.5 }}>
          Welcome, {firstName}. Set your own password
        </Typography>
        <Typography sx={{ color: "#667085", fontSize: 14.5, mb: 3 }}>
          For your security, replace the temporary password from your email before you continue.
        </Typography>

        <ChangePasswordForm
          session={session}
          onChanged={onChanged}
          currentLabel="Temporary password (from your email)"
          submitLabel="Save and continue"
        />

        <Stack direction="row" sx={{ justifyContent: "center", mt: 2 }}>
          <Button size="small" onClick={onSignOut} sx={{ color: "#667085" }}>
            Sign out
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}