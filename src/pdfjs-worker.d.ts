/** pdf.js 작업자 모듈 (src/lib/plotImage.ts가 같은 스레드에서 쓰려고 불러온다) */
declare module "pdfjs-dist/build/pdf.worker.min.mjs" {
  export const WorkerMessageHandler: unknown;
}
