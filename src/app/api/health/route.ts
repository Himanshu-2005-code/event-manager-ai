export const dynamic = "force-dynamic";

/** Health check for Cloud Run / uptime monitors. Reports whether the AI key is configured, never the key itself. */
export function GET(): Response {
  return Response.json(
    { status: "ok", ai: Boolean(process.env.GEMINI_API_KEY) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
