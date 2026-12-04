/**
 * 배치도 도면 파일 읽기 (브라우저 전용): 이미지(PNG·JPG 등)와 PDF(쪽 고르기).
 * 화면과 A3 인쇄에 충분한 크기(긴 변 2400px)로 줄이고, webp·jpeg·png 중 가장 작은 것으로 저장한다.
 * PDF는 pdf.js(Apache-2.0)를 필요할 때만 불러온다. 작업자 스레드 없이 같은 화면에서 그려서
 * 따로 받아야 할 파일이 없다(한 번 불러온 뒤에는 오프라인에서도 동작).
 */

/** 저장할 긴 변 (A3 가로 인쇄 폭 약 400mm × 150dpi) */
export const PLOT_MAX_SIDE = 2400;
/** 이보다 크면 한 단계씩 더 줄인다 (Show JSON·버전·백업이 무거워지지 않게) */
export const PLOT_TARGET_BYTES = 900_000;

export type PlotImage = { dataUrl: string; width: number; height: number };

const bytesOf = (dataUrl: string) => Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/** 캔버스를 가장 작게 저장되는 형식으로 (흰 바탕 위에) */
function encode(src: CanvasImageSource, w: number, h: number): string {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  const out = [c.toDataURL("image/webp", 0.85), c.toDataURL("image/jpeg", 0.85), c.toDataURL("image/png")]
    // webp를 못 만드는 브라우저는 png를 돌려준다 — 형식 이름이 맞는 것만
    .filter((u, i) => u.startsWith(`data:image/${["webp", "jpeg", "png"][i]}`));
  return out.reduce((a, b) => (b.length < a.length ? b : a));
}

/** 긴 변을 PLOT_MAX_SIDE 이하로, 용량이 크면 더 줄여서 */
function shrink(src: CanvasImageSource, w0: number, h0: number): PlotImage {
  let side = PLOT_MAX_SIDE;
  for (;;) {
    const k = Math.min(1, side / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k));
    const h = Math.max(1, Math.round(h0 * k));
    const dataUrl = encode(src, w, h);
    if (bytesOf(dataUrl) <= PLOT_TARGET_BYTES || side <= 1200) return { dataUrl, width: w, height: h };
    side = Math.round(side * 0.8);
  }
}

export async function readImageFile(file: Blob): Promise<PlotImage> {
  const bmp = await createImageBitmap(file);
  try {
    return shrink(bmp, bmp.width, bmp.height);
  } finally {
    bmp.close();
  }
}

export const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

type PdfDoc = { numPages: number; getPage(n: number): Promise<PdfPage>; destroy(): Promise<void> };
type PdfPage = {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvas: HTMLCanvasElement; viewport: unknown; background?: string }): { promise: Promise<void> };
};

async function pdfjs() {
  // 작업자 모듈을 먼저 불러 두면 pdf.js가 같은 스레드에서 처리한다 (작업자 파일 주소가 필요 없음)
  const g = globalThis as { pdfjsWorker?: unknown };
  if (!g.pdfjsWorker) g.pdfjsWorker = await import("pdfjs-dist/build/pdf.worker.min.mjs");
  return import("pdfjs-dist");
}

/** pdf.js를 미리 불러 둔다 (서비스 워커가 저장해 두어 오프라인에서도 PDF를 읽게) */
export function preloadPdf(): void {
  void pdfjs().catch(() => {});
}

export async function openPdf(file: Blob): Promise<PdfDoc> {
  const lib = await pdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({ data });
  const doc = await task.promise;
  return {
    numPages: doc.numPages,
    getPage: (n) => doc.getPage(n) as unknown as Promise<PdfPage>,
    // 문서를 닫는 것은 불러오기 작업 쪽 (pdf.js 6)
    destroy: () => task.destroy(),
  };
}

/** PDF 한 쪽을 그림으로. maxSide: 미리보기는 작게 */
export async function renderPdfPage(doc: PdfDoc, n: number, maxSide = PLOT_MAX_SIDE): Promise<PlotImage> {
  const page = await doc.getPage(n);
  const v1 = page.getViewport({ scale: 1 });
  const scale = maxSide / Math.max(v1.width, v1.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, background: "#ffffff" }).promise;
  return maxSide === PLOT_MAX_SIDE ? shrink(canvas, canvas.width, canvas.height) : { dataUrl: canvas.toDataURL("image/jpeg", 0.7), width: canvas.width, height: canvas.height };
}

/** 도면 내용의 해시 (크루 공유에 같은 도면을 다시 올리지 않으려고) */
export async function imageHash(dataUrl: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
