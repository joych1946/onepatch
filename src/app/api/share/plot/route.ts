/**
 * 크루 공유의 도면 이미지.
 * POST /api/share/plot {id, key, hash, data}  → 올리기. 공유 내용(payload.plotImage)이 이 해시를 가리킬 때만 받는다
 *   (그래서 순서는 공유 내용 먼저, 이미지 나중). 해시는 data URL 글자의 SHA-256 앞 32자 — 서버가 다시 계산해 확인.
 * GET  /api/share/plot?id=…&h=…           → 이미지. 해시가 주소에 있어 내용이 바뀌지 않으므로 오래 캐시(크루 폰에서 오프라인으로도 보이게).
 * 공유를 중지하거나 도면을 빼면 /api/share가 지운다.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { PLOT_HASH_RE, PLOT_IMAGE_MAX_CHARS } from "@/model/share";
import { ID_RE, imageType, keyMatches, shareBackend } from "@/server/shareStore";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const NOT_CONNECTED = { error: "공유 저장소가 연결되지 않았습니다." };

async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[share/plot]", e);
    return json({ error: `공유 저장소 오류: ${msg}` }, 502);
  }
}

export async function GET(request: Request) {
  return guard(async () => {
    const q = new URL(request.url).searchParams;
    const id = q.get("id") ?? "";
    const h = q.get("h") ?? "";
    if (!ID_RE.test(id) || !PLOT_HASH_RE.test(h)) return json({ error: "잘못된 주소입니다." }, 400);
    const store = shareBackend();
    if (!store) return json(NOT_CONNECTED, 503);
    const rec = await store.read(id);
    if (!rec || rec.plotImage !== h) return json({ error: "도면이 없습니다." }, 404);
    const bytes = await store.readImage(id, h);
    const type = bytes && imageType(bytes);
    if (!bytes || !type) return json({ error: "도면이 없습니다." }, 404);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}

const Body = z.object({
  id: z.string().regex(ID_RE),
  key: z.string().min(20).max(200),
  hash: z.string().regex(PLOT_HASH_RE),
  data: z.string().max(PLOT_IMAGE_MAX_CHARS),
});

export async function POST(request: Request) {
  return guard(async () => {
    const store = shareBackend();
    if (!store) return json(NOT_CONNECTED, 503);
    const text = await request.text();
    if (text.length > PLOT_IMAGE_MAX_CHARS + 1000) return json({ error: "도면이 너무 큽니다." }, 413);
    let body: z.infer<typeof Body>;
    try {
      body = Body.parse(JSON.parse(text));
    } catch {
      return json({ error: "형식이 맞지 않습니다." }, 400);
    }
    const rec = await store.read(body.id);
    if (!rec) return json({ error: "공유가 없거나 중지되었습니다." }, 404);
    if (!keyMatches(body.key, rec.keyHash)) return json({ error: "이 공유를 바꿀 권한이 없습니다." }, 403);
    if (rec.payload.plotImage !== body.hash) return json({ error: "공유 내용이 이 도면을 가리키지 않습니다." }, 409);
    if (createHash("sha256").update(body.data).digest("hex").slice(0, 32) !== body.hash) return json({ error: "도면 해시가 맞지 않습니다." }, 400);
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.data);
    if (!m) return json({ error: "PNG·JPG·WebP 이미지만 올릴 수 있습니다." }, 400);
    const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
    const type = imageType(bytes);
    if (!type) return json({ error: "이미지 내용이 형식과 맞지 않습니다." }, 400);
    if (rec.plotImage !== body.hash) {
      await store.writeImage(body.id, body.hash, bytes, type);
      if (rec.plotImage) await store.removeImage(body.id, rec.plotImage);
      await store.write(body.id, { ...rec, plotImage: body.hash });
    }
    return json({ hash: body.hash });
  });
}
