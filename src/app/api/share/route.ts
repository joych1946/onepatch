/**
 * 크루 공유 API.
 * GET  /api/share?id=…            → 공유 내용 (로그인 없음, 읽기 전용, 캐시 안 함)
 * POST /api/share {payload}        → 새 공유: { id, key }
 * POST /api/share {id, key, payload} → 업데이트 (키가 맞아야)
 * POST /api/share {id, key, stop: true} → 공유 중지(삭제, 도면 이미지도)
 * 도면 이미지는 /api/share/plot (공유 내용을 올린 뒤 따로)
 */
import { z } from "zod";
import { SHARE_MAX_BYTES, SharePayloadSchema } from "@/model/share";
import { hashKey, ID_RE, keyMatches, newShareId, newShareKey, shareBackend } from "@/server/shareStore";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const NOT_CONNECTED = { error: "공유 저장소가 연결되지 않았습니다. Vercel 프로젝트에 Blob 저장소를 연결하세요 (README 참고)." };

/** 저장소 오류를 숨기지 않고 알려 준다 (Vercel 로그에도 남김) */
async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[share]", e);
    return json({ error: `공유 저장소 오류: ${msg}` }, 502);
  }
}

export async function GET(request: Request) {
  return guard(() => getShare(request));
}

export async function POST(request: Request) {
  return guard(() => postShare(request));
}

async function getShare(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!ID_RE.test(id)) return json({ error: "잘못된 공유 링크입니다." }, 400);
  const store = shareBackend();
  if (!store) return json(NOT_CONNECTED, 503);
  const rec = await store.read(id);
  if (!rec) return json({ error: "공유가 없거나 중지되었습니다." }, 404);
  return json(rec.payload);
}

const Body = z.object({
  id: z.string().regex(ID_RE).optional(),
  key: z.string().min(20).max(200).optional(),
  payload: SharePayloadSchema.optional(),
  stop: z.boolean().optional(),
});

async function postShare(request: Request) {
  const store = shareBackend();
  if (!store) return json(NOT_CONNECTED, 503);
  const text = await request.text();
  if (text.length > SHARE_MAX_BYTES) return json({ error: "공유 내용이 너무 큽니다." }, 413);
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(JSON.parse(text));
  } catch {
    return json({ error: "형식이 맞지 않습니다." }, 400);
  }

  if (!body.id) {
    if (!body.payload) return json({ error: "공유 내용이 없습니다." }, 400);
    const id = newShareId();
    const key = newShareKey();
    await store.write(id, { keyHash: hashKey(key), payload: body.payload });
    return json({ id, key });
  }

  const rec = await store.read(body.id);
  if (!rec) return json({ error: "공유가 없거나 중지되었습니다." }, 404);
  if (!body.key || !keyMatches(body.key, rec.keyHash)) return json({ error: "이 공유를 바꿀 권한이 없습니다." }, 403);
  if (body.stop) {
    if (rec.plotImage) await store.removeImage(body.id, rec.plotImage);
    await store.remove(body.id);
    return json({ stopped: true });
  }
  if (!body.payload) return json({ error: "공유 내용이 없습니다." }, 400);
  // 도면을 빼거나 바꿨으면 올라 있던 이미지는 지운다 (빼기로 한 도면이 서버에 남지 않게)
  let plotImage = rec.plotImage;
  if (plotImage && body.payload.plotImage !== plotImage) {
    await store.removeImage(body.id, plotImage);
    plotImage = undefined;
  }
  await store.write(body.id, { keyHash: rec.keyHash, payload: body.payload, ...(plotImage ? { plotImage } : {}) });
  return json({ id: body.id });
}
