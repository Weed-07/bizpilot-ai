"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[bizpilot] global error", { digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f8fafc",
          color: "#0b1f3a",
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          padding: "24px",
        }}
      >
        <main style={{ maxWidth: "32rem", textAlign: "center" }}>
          <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 600 }}>BizPilot AI could not load</h1>
          <p style={{ marginTop: "12px", color: "#475569", lineHeight: 1.6 }}>
            An unexpected error interrupted the application. No data was changed. Please try again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "20px",
              height: "44px",
              padding: "0 20px",
              border: 0,
              borderRadius: "12px",
              background: "#2563eb",
              color: "#ffffff",
              fontSize: "0.875rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
