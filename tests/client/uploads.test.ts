import { afterEach, expect, it, vi } from "vitest";
import { HttpTransport } from "../../src/client/transport";

afterEach(() => vi.unstubAllGlobals());

it("shows a short error before sending an oversized squad or clone form", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const transport = new HttpTransport();
  const file = new File([new Uint8Array(3_999_999)], "sheet.pdf", { type: "application/pdf" });
  const error = { kind: "refused", message: "The upload must fit in 4 MB. Choose a smaller file." };
  await expect(transport.squad(file)).rejects.toMatchObject(error);
  await expect(transport.clone({ file, name: "A", language: "hi-IN" })).rejects.toMatchObject(error);
  expect(fetch).not.toHaveBeenCalled();
});

it("sends a small serialized form with its boundary", async () => {
  const fetch = vi.fn(async (_url: string, init: RequestInit) => {
    const request = new Request("https://demo.example/api/squad", init);
    expect(request.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    const file = (await request.formData()).get("file") as File;
    expect(file.name).toBe("sheet.pdf");
    expect(await file.text()).toBe("%PDF-");
    return Response.json({ names: ["Player"] });
  });
  vi.stubGlobal("fetch", fetch);
  await expect(new HttpTransport().squad(new File(["%PDF-"], "sheet.pdf", { type: "application/pdf" }))).resolves.toEqual(["Player"]);
  expect(fetch).toHaveBeenCalledOnce();
});
