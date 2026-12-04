import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSampleShow } from "@/sample/fivePieceBand";
import type { Show } from "@/model/schema";
import { buildSharePayload, SharePayloadSchema } from "@/model/share";
import { createStagePlot, FULL_CROP } from "@/model/stagePlot";
import { draftSpots, placeSpot } from "@/model/plotSpots";
import { POST as sharePost } from "@/app/api/share/route";
import { GET as plotGet, POST as plotPost } from "@/app/api/share/plot/route";

// 1×1 PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const hashOf = (d: string) => createHash("sha256").update(d).digest("hex").slice(0, 32);

function withPlot(image: string | null): Show {
  const s = createSampleShow();
  const bg = image ? { image, width: 1000, height: 600, fileName: "hall.png", page: null, audience: "bottom" as const, fine: 0, crop: FULL_CROP, dim: 0 } : null;
  let plot = draftSpots(s, createStagePlot(bg));
  plot = placeSpot(plot, plot.spots[0].id, { x: 500, y: 300 });
  return { ...s, stagePlot: plot };
}

const post = (fn: (r: Request) => Promise<Response>, url: string, body: unknown) =>
  fn(new Request(`http://x${url}`, { method: "POST", body: JSON.stringify(body) }));

describe("크루 공유: 배치도", () => {
  it("배치도가 있으면 그릴 값만 담고 도면은 해시로 (data URL은 보내지 않음)", () => {
    const p = buildSharePayload(withPlot(PNG), null, undefined, hashOf(PNG));
    expect(SharePayloadSchema.parse(p)).toBeTruthy();
    expect(p.plot?.bg?.href).toBe("");
    expect(p.plotImage).toBe(hashOf(PNG));
    expect(JSON.stringify(p)).not.toContain("base64");
    expect(p.plot?.legend[0]).toMatchObject({ ch: "1–10" });
    // 도면을 빼면 null, 배치도가 없으면 둘 다 없음 (예전 공유본과 같은 모양)
    expect(buildSharePayload(withPlot(PNG), null, undefined, null).plotImage).toBeNull();
    const none = buildSharePayload(createSampleShow(), null);
    expect("plot" in none).toBe(false);
    expect(SharePayloadSchema.parse(none)).toBeTruthy();
  });

  describe("API (파일 저장소)", () => {
    const prev = process.env.ONEPATCH_SHARE_DIR;
    afterEach(() => {
      if (prev === undefined) delete process.env.ONEPATCH_SHARE_DIR;
      else process.env.ONEPATCH_SHARE_DIR = prev;
    });

    it("공유 → 도면 올리기 → 크루가 받음, 도면을 빼거나 중지하면 서버에서 지움", async () => {
      const dir = mkdtempSync(join(tmpdir(), "onepatch-plot-"));
      process.env.ONEPATCH_SHARE_DIR = dir;
      const h = hashOf(PNG);
      const res = await post(sharePost, "/api/share", { payload: buildSharePayload(withPlot(PNG), null, undefined, h) });
      const { id, key } = (await res.json()) as { id: string; key: string };

      // 틀린 키, 틀린 해시, 공유 내용이 가리키지 않는 도면은 거절
      expect((await post(plotPost, "/api/share/plot", { id, key: "x".repeat(30), hash: h, data: PNG })).status).toBe(403);
      expect((await post(plotPost, "/api/share/plot", { id, key, hash: "0".repeat(32), data: PNG })).status).toBe(409);
      const html = "data:image/png;base64,PGh0bWw+";
      expect((await post(plotPost, "/api/share/plot", { id, key, hash: h, data: html })).status).toBe(400);
      // 올리기 전에는 크루가 못 받음
      expect((await plotGet(new Request(`http://x/api/share/plot?id=${id}&h=${h}`))).status).toBe(404);

      expect((await post(plotPost, "/api/share/plot", { id, key, hash: h, data: PNG })).status).toBe(200);
      const img = await plotGet(new Request(`http://x/api/share/plot?id=${id}&h=${h}`));
      expect(img.status).toBe(200);
      expect(img.headers.get("Content-Type")).toBe("image/png");
      expect(img.headers.get("Cache-Control")).toContain("immutable");
      expect(new Uint8Array(await img.arrayBuffer()).slice(0, 4)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));

      // 같은 도면으로 다시 공유하면 그대로
      await post(sharePost, "/api/share", { id, key, payload: buildSharePayload(withPlot(PNG), null, undefined, h) });
      expect((await plotGet(new Request(`http://x/api/share/plot?id=${id}&h=${h}`))).status).toBe(200);
      // 도면을 빼고 공유 → 이미지 파일까지 지움
      await post(sharePost, "/api/share", { id, key, payload: buildSharePayload(withPlot(PNG), null, undefined, null) });
      expect((await plotGet(new Request(`http://x/api/share/plot?id=${id}&h=${h}`))).status).toBe(404);
      expect(readdirSync(dir).filter((f) => f.includes("-plot-"))).toEqual([]);

      // 다시 넣고 중지 → 모두 지움
      await post(sharePost, "/api/share", { id, key, payload: buildSharePayload(withPlot(PNG), null, undefined, h) });
      await post(plotPost, "/api/share/plot", { id, key, hash: h, data: PNG });
      expect(readdirSync(dir).filter((f) => f.includes("-plot-")).length).toBe(1);
      await post(sharePost, "/api/share", { id, key, stop: true });
      expect(readdirSync(dir)).toEqual([]);
    });
  });
});
