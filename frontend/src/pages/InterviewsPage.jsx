import { Paper, Typography } from "@mui/material";

// Placeholder until the sales module backend is built.
export default function InterviewsPage() {
  return (
    <>
      <Typography component="h1" variant="h4" sx={{ mb: 3, fontWeight: 700 }}>
        Interviews
      </Typography>
      <Paper
        variant="outlined"
        sx={{ p: { xs: 4, md: 6 }, textAlign: "center", borderColor: "#e2e8f0" }}
      >
        <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
          Coming soon
        </Typography>
        <Typography color="text.secondary">
          Interview scheduling will appear here once the interviews API is ready.
        </Typography>
      </Paper>
    </>
  );
}