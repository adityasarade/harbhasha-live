import { SarvamError } from "../../../core/sarvam";
import { readSquad, SQUAD_MAX_RUPEES } from "../../../core/squad";
import { failure, fileFrom, holdBudget, rateLimit, readForm, Refusal, sameSiteOnly, sniff } from "../_lib/http";
import { limits } from "../_lib/limits";

export const maxDuration = 60;

const MAX_BYTES = 8_000_000;
const TYPES: Record<string, string> = { "application/pdf": "team.pdf", "image/png": "team.png", "image/jpeg": "team.jpg" };

export async function POST(request: Request): Promise<Response> {
  try {
    sameSiteOnly(request);
    rateLimit(request, limits.squad);
    const file = fileFrom(await readForm(request, MAX_BYTES), "file");
    const type = await sniff(file);
    const name = type && TYPES[type];
    if (!name) throw new Refusal(415, "wrong_type", "Send a JPG, a PNG or a PDF.");
    // An image is one page. A PDF may hold up to 20, and Document AI refuses more.
    const hold = holdBudget(type === "application/pdf" ? SQUAD_MAX_RUPEES : 0.6);
    try {
      const { names, rupees } = await readSquad(new Blob([await file.arrayBuffer()], { type }), name, request.signal);
      hold.settle(rupees);
      return Response.json({ names });
    } catch (error) {
      // A file Sarvam turned away costs nothing. After any other failure the estimate stays spent.
      if (error instanceof SarvamError && error.kind === "rejected") hold.settle(0);
      throw error;
    }
  } catch (error) {
    return failure(error);
  }
}
