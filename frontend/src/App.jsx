import { useCallback, useEffect, useState } from "react";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";

import LoginPage from "./pages/LoginPage";
import Dashboard from "./pages/Dashboard";
import ChangePasswordPage from "./pages/ChangePasswordPage";
import { getCurrentUser, setUnauthorizedHandler } from "./api";

// The session lives in sessionStorage so a page refresh keeps you signed in
// (it is cleared when the browser tab is closed).
const SESSION_KEY = "it-staffing-session";

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) ?? null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage can be unavailable (e.g. private mode).
  }
}

const theme = createTheme({
  palette: {
    primary: {
      main: "#2563eb",
    },
    background: {
      default: "#f8fafc",
    },
    text: {
      primary: "#0f172a",
      secondary: "#64748b",
    },
  },
  typography: {
    fontFamily: '"Segoe UI", Arial, sans-serif',
    h3: {
      fontSize: "2.4rem",
      fontWeight: 750,
      letterSpacing: "-1px",
    },
    button: {
      textTransform: "none",
      fontWeight: 600,
    },
  },
  shape: {
    borderRadius: 12,
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
    },
  },
});

export default function App() {
  const [session, setSessionState] = useState(loadSession);

  const setSession = useCallback((next) => {
    saveSession(next);
    setSessionState(next);
  }, []);

  // Any 401 on an authenticated request sends the user back to the login page.
  useEffect(() => {
    setUnauthorizedHandler(() => setSession(null));
    return () => setUnauthorizedHandler(null);
  }, [setSession]);

  // After a refresh, check the saved token is still valid and refresh the profile.
  const savedToken = session?.token;
  useEffect(() => {
    if (!savedToken) return;
    getCurrentUser(savedToken)
      .then((user) =>
        setSessionState((current) =>
          current?.token === savedToken ? { ...current, user } : current
        )
      )
      .catch(() => {}); // a 401 is already handled by the unauthorized handler
  }, [savedToken]);

  // A password change returns a new token (older tokens stop working).
  const applyNewSession = useCallback(
    (result) => setSession({ ...session, token: result.access_token, user: result.user }),
    [session, setSession]
  );

  let page;
  if (!session) {
    page = <LoginPage onLogin={setSession} />;
  } else if (session.user.must_change_password) {
    page = <ChangePasswordPage session={session} onChanged={applyNewSession} onSignOut={() => setSession(null)} />;
  } else {
    page = <Dashboard session={session} onSessionChange={applyNewSession} onSignOut={() => setSession(null)} />;
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {page}
    </ThemeProvider>
  );
}