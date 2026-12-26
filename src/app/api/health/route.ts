import { connection } from "next/server";
import { voiceCloningAllowed } from "../../../core/clone";
import { budget, dailyCap } from "../_lib/limits";

export async function GET() {
  await connection();
  const rupeesCap = dailyCap();
  const [today, spent] = await Promise.resolve()
    .then(() => budget())
    .then(async (b) => [await b.today(), (await b.ever()) >= b.totalCap] as const)
    .catch(() => [null, false] as const);
  return Response.json(
    {
      ok: Boolean(process.env.SARVAM_API_KEY) && today !== null && today < rupeesCap && !spent,
      rupeesToday: today === null ? null : Number(today.toFixed(2)),
      rupeesCap,
      allowVoiceCloning: voiceCloningAllowed(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
