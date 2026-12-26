import { VOICES } from "../../../core/voices";

/** The first voice in each list is the default. */
export function GET() {
  return Response.json(VOICES);
}
