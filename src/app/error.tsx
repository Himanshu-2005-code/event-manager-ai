"use client";

import { useEffect } from "react";

/** Friendly fallback if any part of the page crashes, so users never see a blank screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Page error:", error.digest ?? error.message);
  }, [error]);

  return (
    <main id="main" className="card error-page" role="alert">
      <h1>Something went wrong</h1>
      <p>The planner hit an unexpected problem. Your inputs were not saved anywhere, so it is safe to try again.</p>
      <button type="button" className="primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
