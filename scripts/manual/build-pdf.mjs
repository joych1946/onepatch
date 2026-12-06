/**
 * 매뉴얼 PDF 만들기 (A4 세로, 목차 쪽 번호, 아래쪽 쪽 번호)
 *
 *   npm run manual:pdf                 # → docs/manual/out/ (커밋하지 않음)
 *   npm run manual:pdf -- ~/Documents/OnePatch   # 다른 폴더로
 *
 * 순서: 원본(md) → public/help (build-help) → 브라우저로 인쇄 → PDF에서 각 장의 쪽을 찾아 목차에 넣고 다시 인쇄.
 * 크루 안내가 2쪽을 넘으면 알린다.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildHelp } from "./build-help.mjs";
import { parseManual } from "./md.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const arg = process.argv[2];
const OUT = arg ? resolve(arg.replace(/^~(?=\/|$)/, homedir())) : join(ROOT, "docs/manual/out");
mkdirSync(OUT, { recursive: true });

const { commit } = buildHelp();
const JOBS = [
  { html: "index.html", md: "manual.md", name: "OnePatch_사용_매뉴얼", maxPages: null },
  { html: "crew.html", md: "crew.md", name: "OnePatch_크루_안내", maxPages: 2 },
];

async function launch() {
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ channel: "chrome" });
  }
}

/** PDF 쪽마다 글자 (빈칸 없이) */
async function pageTexts(buf) {
  const task = getDocument({ data: new Uint8Array(buf), useSystemFonts: true });
  const doc = await task.promise;
  const texts = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const c = await (await doc.getPage(p)).getTextContent();
    texts.push(c.items.map((it) => it.str).join("").replace(/\s+/g, ""));
  }
  await task.destroy();
  return texts;
}

const browser = await launch();
const results = [];
for (const job of JOBS) {
  const { meta, toc } = parseManual(readFileSync(join(ROOT, "docs/manual", job.md), "utf8"));
  const page = await browser.newPage();
  await page.goto(pathToFileURL(join(ROOT, "public/help", job.html)).href);
  // 화면 밖 그림도 지금 읽게 (loading="lazy"를 풀고 다 읽힐 때까지)
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((i) => {
        i.loading = "eager";
        return i.complete && i.naturalWidth ? null : i.decode().catch(() => null);
      }),
    ),
  );
  await page.emulateMedia({ media: "print" });
  const footer = `<div style="width:100%;font-size:8px;color:#888;padding:0 14mm;display:flex;font-family:-apple-system,'Apple SD Gothic Neo',sans-serif"><span>${meta.title} · ${meta.edition} (${meta.date})</span><span style="margin-left:auto"><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;
  const pdf = () =>
    page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: footer });

  let buf = await pdf();
  if (toc.length > 2) {
    // 각 제목이 처음 나오는 쪽 (목차 쪽 뒤에서, 앞 제목보다 앞으로 가지 않게)
    const texts = await pageTexts(buf);
    const tocPage = texts.findIndex((t) => t.startsWith("목차") || t.includes("목차"));
    let from = tocPage + 1;
    const pages = {};
    for (const t of toc) {
      const key = t.text.replace(/\s+/g, "");
      const at = texts.findIndex((x, k) => k >= from && x.includes(key));
      if (at < 0) throw new Error(`PDF에서 제목을 못 찾았습니다: ${t.text}`);
      pages[t.id] = at + 1;
      from = at;
    }
    await page.evaluate((pages) => {
      for (const el of document.querySelectorAll(".toc .pg")) el.textContent = String(pages[el.dataset.for] ?? "");
    }, pages);
    buf = await pdf();
  }
  const n = (await pageTexts(buf)).length;
  const file = join(OUT, `${job.name}_${meta.edition}.pdf`);
  writeFileSync(file, buf);
  results.push({ file, n });
  if (job.maxPages && n > job.maxPages) console.warn(`⚠ ${job.name}: ${n}쪽 — ${job.maxPages}쪽을 넘습니다`);
  await page.close();
}
await browser.close();
for (const r of results) console.log(`PDF ${r.n}쪽 → ${r.file}`);
console.log(`기준 앱 커밋 ${commit}`);
