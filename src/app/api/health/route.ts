import { connection } from "next/server";
import { voiceCloningAllowed } from "../../../core/clone";
import { budget, dailyCap } from "../_lib/limits";

export async function GET() {
  await connection();
  const rupeesCap = dailyCap();
  const today = await Promise.resolve().then(() => budget().today()).catch(() => null);
  return Response.json(
    {
      ok: Boolean(process.env.SARVAM_API_KEY) && today !== null && today < rupeesCap,
      rupeesToday: today === null ? null : Number(today.toFixed(2)),
      rupeesCap,
      allowVoiceCloning: voiceCloningAllowed(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
