import { connection } from "next/server";
import { Planner } from "@/components/Planner";

export default async function Home() {
  // Render per request so the CSP nonce from the proxy is applied.
  await connection();
  return (
    <>
      <header className="site-header">
        <p className="eyebrow">Multi-agent AI planner · Powered by Google Gemini</p>
        <h1>Plan any event in seconds, with three AI agents checking each other</h1>
        <ol className="flow" aria-label="How the agents work together">
          <li>
            <span aria-hidden="true">🧠</span> <strong>Mastermind</strong> breaks the event into tasks
          </li>
          <li>
            <span aria-hidden="true">🛠️</span> <strong>Workhorse</strong> builds the schedule, budget and checklist
          </li>
          <li>
            <span aria-hidden="true">😈</span> <strong>Devil&apos;s Advocate</strong> finds mistakes and sends work back
          </li>
        </ol>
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
