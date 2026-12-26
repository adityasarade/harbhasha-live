import { readSquad, SQUAD_MAX_RUPEES } from "../../../core/squad";
import { SarvamHttp } from "../../../core/sarvam";
import { failure, fileFrom, holdBudget, NO_LIMIT, ownKey, rateLimit, readForm, Refusal, sameSiteOnly, sniff, visitorAddress } from "../_lib/http";
import { MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE } from "../_lib/upload";

export const maxDuration = 60;

const TYPES: Record<string, string> = { "application/pdf": "team.pdf", "image/png": "team.png", "image/jpeg": "team.jpg" };

export async function POST(request: Request): Promise<Response> {
  let own = false;
  try {
    sameSiteOnly(request);
    const visitor = visitorAddress(request);
    const key = ownKey(request);
    own = Boolean(key);
    await rateLimit(visitor, "squad");
    const file = fileFrom(await readForm(request, MAX_UPLOAD_BYTES, UPLOAD_TOO_LARGE), "file");
    const type = await sniff(file);
    const name = type && TYPES[type];
    if (!name) throw new Refusal(415, "wrong_type", "Send a JPG, a PNG or a PDF.");
    // An image is one page. A PDF may hold up to 20, and Document AI refuses more.
    const hold = key ? NO_LIMIT : await holdBudget(visitor, type === "application/pdf" ? SQUAD_MAX_RUPEES : 0.6);
    const { names, rupees } = await readSquad(file.slice(0, file.size, type), name, request.signal, new SarvamHttp(key));
    await hold.settle(rupees);
    return Response.json({ names });
  } catch (error) {
    return failure(error, own);
  }
}
