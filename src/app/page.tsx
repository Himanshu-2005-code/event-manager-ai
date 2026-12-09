import { connection } from "next/server";
import { Planner } from "@/components/Planner";

export default async function Home() {
  // Render per request so the CSP nonce from the proxy is applied.
  await connection();
  return (
    <>
      <header className="site-header">
        <h1>Event Manager AI</h1>
        <p>
          Three AI agents plan your event. <strong>Mastermind</strong> breaks it down, <strong>Workhorse</strong> does
          the work, and <strong>Devil&apos;s Advocate</strong> checks for mistakes and sends work back.
        </p>
      </header>
      <main id="main" tabIndex={-1}>
        <Planner />
      </main>
      <footer className="site-footer">
        <p>Built for PromptWars × Syntax Squad. Amounts in Indian rupees (₹). Times in IST.</p>
      </footer>
    </>
  );
}
