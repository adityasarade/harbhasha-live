import { connection } from "next/server";
import { limits } from "../_lib/limits";

export async function GET() {
  await connection(); // Read the counters on each request, not once at build time.
  const { today, cap } = limits.budget;
  return Response.json(
    { ok: Boolean(process.env.SARVAM_API_KEY) && today < cap, rupeesToday: Number(today.toFixed(2)), rupeesCap: cap },
    { headers: { "cache-control": "no-store" } },
  );
}
