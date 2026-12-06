/**
 * 앱 안 도움말 만들기: docs/manual/*.md → public/help/ (빌드 때 만들고 커밋하지 않는다)
 *   public/help/index.html   감독용 전체 매뉴얼
 *   public/help/crew.html    크루 안내 (2쪽)
 *   public/help/help.css, img/*.jpg
 *   public/help/files.json   서비스 워커가 미리 저장할 파일 목록 (scripts/build-sw.mjs가 읽음)
 *
 *   node scripts/manual/build-help.mjs     (npm run build·dev 앞에 저절로 돈다)
 *
 * 판 정보의 커밋 = Vercel 커밋 → git 커밋(작업 중인 변경이 있으면 표시).
 */
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseManual } from "./md.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const SRC = join(ROOT, "docs/manual");
const OUT = join(ROOT, "public/help");

const sh = (cmd) => {
  try {
    return execSync(cmd, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
};
export function appCommit() {
  const v = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);
  if (v) return v;
  const c = sh("git rev-parse --short HEAD");
  if (!c) return "알 수 없음";
  // 매뉴얼 산출물·서비스 워커 말고 바뀐 파일이 있으면 "작업 중"
  const dirty = sh("git status --porcelain").split("\n").filter((l) => l.trim() && !/public\/(help|sw\.js)/.test(l));
  return dirty.length ? `${c} + 작업 중 변경` : c;
}

const DOCS = [
  { src: "manual.md", out: "index.html", other: { href: "crew.html", label: "크루 안내" } },
  { src: "crew.md", out: "crew.html", other: { href: "index.html", label: "감독용 매뉴얼" } },
];

function page(doc, parsed, commit) {
  const { meta, html, toc } = parsed;
  const tocHtml = toc
    .map((t) => `<li class="l${t.level}"><a href="#${t.id}"><span class="t">${t.text}</span><span class="pg" data-for="${t.id}"></span></a></li>`)
    .join("");
  const colophon = `<section class="colophon" id="edition"><h2>판 정보</h2><table><tbody>
<tr><th>판</th><td>${meta.edition} · ${meta.date}</td></tr>
<tr><th>기준 앱</th><td>${meta.basis} · 커밋 <code>${commit}</code></td></tr>
<tr><th>앱 주소</th><td><a href="${meta.app}">${meta.app}</a></td></tr>
</tbody></table></section>`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title} — ${meta.edition}</title>
<link rel="stylesheet" href="help.css">
</head>
<body class="${doc.out === "crew.html" ? "crew" : "full"}">
<header class="bar">
  <a href="/" id="back">← 앱으로</a>
  <b>${meta.title}</b>
  <a href="${doc.other.href}">${doc.other.label}</a>
</header>
<main>
<section class="cover">
  <h1 class="title">${meta.title}</h1>
  <p class="sub">${meta.subtitle}</p>
  <p class="meta">${meta.edition} · ${meta.date} · ${meta.basis} · 읽는 사람: ${meta.reader}</p>
  <p class="meta">앱 주소: <a href="${meta.app}">${meta.app}</a></p>
</section>
${toc.length > 2 ? `<nav class="toc" aria-label="목차"><h2>목차</h2><ol>${tocHtml}</ol></nav>` : ""}
<article>
${html}
</article>
${colophon}
</main>
<script>
// 앱에서 ?를 눌러 왔으면 그 화면으로 돌아가기
document.getElementById("back").addEventListener("click", function (e) {
  try {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
  } catch (_) {}
});
</script>
</body>
</html>
`;
}

export function buildHelp({ quiet = false } = {}) {
  const commit = appCommit();
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "img"), { recursive: true });
  const files = { pages: [], crew: ["/help/help.css"], images: [] };
  const used = new Set();
  for (const doc of DOCS) {
    const parsed = parseManual(readFileSync(join(SRC, doc.src), "utf8"));
    for (const img of parsed.images) {
      if (!existsSync(join(SRC, img))) throw new Error(`${doc.src}: 그림이 없습니다: ${img} (npm run manual:capture)`);
      used.add(img);
      if (doc.out === "crew.html") files.crew.push(`/help/${img}`);
    }
    writeFileSync(join(OUT, doc.out), page(doc, parsed, commit));
    files.pages.push(`/help/${doc.out}`);
  }
  for (const img of used) copyFileSync(join(SRC, img), join(OUT, img));
  files.images = [...used].map((p) => `/help/${p}`).filter((p) => !files.crew.includes(p));
  copyFileSync(join(SRC, "help.css"), join(OUT, "help.css"));
  writeFileSync(join(OUT, "files.json"), JSON.stringify(files, null, 1));
  const unused = readdirSync(join(SRC, "img")).filter((f) => !used.has(`img/${f}`));
  if (!quiet) console.log(`도움말 ${files.pages.length}쪽, 그림 ${used.size}장 → public/help (커밋 ${commit})${unused.length ? ` · 안 쓴 그림: ${unused.join(", ")}` : ""}`);
  return { commit, files };
}

if (import.meta.url === `file://${process.argv[1]}`) buildHelp();
