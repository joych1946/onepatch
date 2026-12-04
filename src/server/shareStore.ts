/**
 * 크루 공유 저장소 (서버 전용).
 * - Vercel Blob이 연결되어 있으면(BLOB_READ_WRITE_TOKEN 또는 BLOB_STORE_ID) 비공개 blob `shares/<id>.json`
 * - 개발·시험용: ONEPATCH_SHARE_DIR 폴더에 파일로
 * - 둘 다 없으면 "연결 안 됨"
 * 레코드 = { keyHash, payload, plotImage? }. 업데이트 키는 해시만 둔다(원래 키는 감독님 브라우저와 전체 백업에만).
 * 도면 이미지는 따로 `shares/<id>-plot-<해시>` (공유 내용 크기 한도와 분리, 바뀔 때만 올림). 레코드의 plotImage가 지금 올라 있는 것.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { del, get, put } from "@vercel/blob";
import type { SharePayload } from "@/model/share";

export interface ShareRecord {
  keyHash: string;
  payload: SharePayload;
  /** 올라 있는 도면 이미지의 해시 */
  plotImage?: string;
}

export interface Backend {
  read(id: string): Promise<ShareRecord | null>;
  write(id: string, rec: ShareRecord): Promise<void>;
  remove(id: string): Promise<void>;
  readImage(id: string, hash: string): Promise<Uint8Array | null>;
  writeImage(id: string, hash: string, bytes: Uint8Array, type: string): Promise<void>;
  removeImage(id: string, hash: string): Promise<void>;
}

const imagePath = (id: string, hash: string) => `${id}-plot-${hash}`;

/** 도면 이미지 형식: 바이트 머리로 판단 (이 셋만 받고 내보낸다) */
export function imageType(b: Uint8Array): string | null {
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/**
 * Blob 저장소는 만들 때 공개(public)·비공개(private)를 고른다. 비공개로 먼저 쓰고, 저장소가 공개라서 거절되면 공개로 바꿔 기억한다.
 * (ONEPATCH_BLOB_ACCESS=public|private로 정할 수도 있다.) 공개여도 경로에 추측할 수 없는 공유 id가 들어가므로 링크를 아는 사람만 본다.
 */
type Access = "private" | "public";
let access: Access = process.env.ONEPATCH_BLOB_ACCESS === "public" ? "public" : "private";
/**
 * 저장소 종류가 맞지 않을 때의 오류: 쓰기는 "private/public/access" 문구, 읽기는 주소가 달라
 * "Failed to fetch blob: 400/403"으로 온다. (서버 인스턴스마다 기억이 따로라 읽기에서 자주 생김)
 */
const accessProblem = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return (/public|private|access/i.test(m) && !/token/i.test(m)) || /Failed to fetch blob: 40[03]/.test(m);
};
async function withAccess<T>(fn: (a: Access) => Promise<T>): Promise<T> {
  try {
    return await fn(access);
  } catch (e) {
    if (process.env.ONEPATCH_BLOB_ACCESS || !accessProblem(e)) throw e;
    const other: Access = access === "private" ? "public" : "private";
    const r = await fn(other);
    access = other;
    return r;
  }
}

const blobBackend: Backend = {
  async read(id) {
    const r = await withAccess((a) => get(`shares/${id}.json`, { access: a, useCache: false }));
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text()) as ShareRecord;
  },
  async write(id, rec) {
    await withAccess((a) =>
      put(`shares/${id}.json`, JSON.stringify(rec), {
        access: a,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 60,
      }),
    );
  },
  async remove(id) {
    await del(`shares/${id}.json`);
  },
  async readImage(id, hash) {
    const r = await withAccess((a) => get(`shares/${imagePath(id, hash)}`, { access: a }));
    if (!r || r.statusCode !== 200) return null;
    return new Uint8Array(await new Response(r.stream).arrayBuffer());
  },
  async writeImage(id, hash, bytes, type) {
    await withAccess((a) =>
      put(`shares/${imagePath(id, hash)}`, Buffer.from(bytes), {
        access: a,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: type,
      }),
    );
  },
  async removeImage(id, hash) {
    await del(`shares/${imagePath(id, hash)}`);
  },
};

function fileBackend(dir: string): Backend {
  const path = (id: string) => join(dir, `${id}.json`);
  return {
    async read(id) {
      try {
        return JSON.parse(await readFile(path(id), "utf8")) as ShareRecord;
      } catch {
        return null;
      }
    },
    async write(id, rec) {
      await mkdir(dir, { recursive: true });
      await writeFile(path(id), JSON.stringify(rec));
    },
    async remove(id) {
      await rm(path(id), { force: true });
    },
    async readImage(id, hash) {
      try {
        return new Uint8Array(await readFile(join(dir, imagePath(id, hash))));
      } catch {
        return null;
      }
    },
    async writeImage(id, hash, bytes) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, imagePath(id, hash)), bytes);
    },
    async removeImage(id, hash) {
      await rm(join(dir, imagePath(id, hash)), { force: true });
    },
  };
}

export function shareBackend(): Backend | null {
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return blobBackend;
  if (process.env.ONEPATCH_SHARE_DIR) return fileBackend(process.env.ONEPATCH_SHARE_DIR);
  return null;
}

/** 공유 id: 추측할 수 없게 (16바이트 → 22자) */
export const newShareId = () => randomBytes(16).toString("base64url");
export const newShareKey = () => randomBytes(32).toString("base64url");
export const ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
export function keyMatches(key: string, hash: string): boolean {
  const a = Buffer.from(hashKey(key), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
