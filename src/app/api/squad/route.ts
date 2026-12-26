import { readSquad, SQUAD_MAX_RUPEES } from "../../../core/squad";
import { failure, fileFrom, holdBudget, rateLimit, readForm, Refusal, sameSiteOnly, sniff, visitorAddress } from "../_lib/http";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE } from "../_lib/upload";

export const maxDuration = 60;

const TYPES: Record<string, string> = { "application/pdf": "team.pdf", "image/png": "team.png", "image/jpeg": "team.jpg" };

export async function POST(request: Request): Promise<Response> {
  try {
    sameSiteOnly(request);
    const visitor = visitorAddress(request);
    await rateLimit(visitor, "squad");
    const file = fileFrom(await readForm(request, MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE), "file");
    const type = await sniff(file);
    const name = type && TYPES[type];
    if (!name) throw new Refusal(415, "wrong_type", "Send a JPG, a PNG or a PDF.");
    // An image is one page. A PDF may hold up to 20, and Document AI refuses more.
    const hold = await holdBudget(visitor, type === "application/pdf" ? SQUAD_MAX_RUPEES : 0.6);
    const { names, rupees } = await readSquad(file.slice(0, file.size, type), name, request.signal);
    await hold.settle(rupees);
    return Response.json({ names });
  } catch (error) {
    return failure(error);
  }
}
