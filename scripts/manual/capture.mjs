/**
 * 사용 매뉴얼 화면 캡처 (docs/manual/img/*.jpg). 샘플 Show만 쓴다 — 실제 공연장 도면·공연 파일·개인 이름은 넣지 않는다.
 *
 *   npm run manual:capture            # 개발 서버를 직접 띄워(포트 3300) 모두 다시 찍기
 *   MANUAL_URL=http://localhost:3100 npm run manual:capture   # 이미 떠 있는 앱으로
 *   npm run manual:capture -- plot print   # 이름에 이 글자가 들어간 장면만
 *
 * DM7 화면(기준 파일이 필요)은 ~/Documents/vender/dm7/basic.dm7f.dmxf (DM Editor 기본 저장 파일)가 있을 때만 찍는다.
 * 파일은 저장소에 넣지 않으며, 캡처에는 파일 이름과 OnePatch 화면만 나온다.
 * 누를 곳에 붉은 번호를 붙인다(mark). 화면이 바뀌면 이 스크립트를 고치고 다시 돌린다.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices } from "playwright-core";

const ROOT = new URL("../../", import.meta.url).pathname;
const OUT = join(ROOT, "docs/manual/img");
const DM7_BASE = join(homedir(), "Documents/vender/dm7/basic.dm7f.dmxf");
const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

/* ───── 서버 ───── */
let server = null;
let BASE = process.env.MANUAL_URL;
const shareDir = mkdtempSync(join(tmpdir(), "onepatch-manual-share-"));
async function startServer() {
  if (BASE) return;
  BASE = "http://localhost:3300";
  server = spawn("npx", ["next", "dev", "-p", "3300"], { cwd: ROOT, env: { ...process.env, ONEPATCH_SHARE_DIR: shareDir }, stdio: "ignore" });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      /* 아직 */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("개발 서버가 뜨지 않았습니다");
}

/* ───── 도우미 ───── */
const HIDE_DEV = "nextjs-portal, [data-nextjs-toast], [data-next-badge-root] { display: none !important; }";
async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch {
    return chromium.launch({ channel: "chrome" });
  }
}
async function prep(page) {
  await page.addStyleTag({ content: HIDE_DEV }).catch(() => {});
}
/** 누를 곳에 번호: [locator, n] 목록 */
async function mark(page, marks) {
  const boxes = [];
  for (const [loc, n] of marks) {
    if (!(await loc.count())) continue;
    const b = await loc.first().boundingBox();
    if (b) boxes.push({ ...b, n });
  }
  await page.evaluate((boxes) => {
    for (const b of boxes) {
      const ring = document.createElement("div");
      ring.className = "manual-mark";
      Object.assign(ring.style, {
        position: "fixed", left: `${b.x - 3}px`, top: `${b.y - 3}px`, width: `${b.width + 6}px`, height: `${b.height + 6}px`,
        border: "2.5px solid #e11d48", borderRadius: "6px", zIndex: 99999, pointerEvents: "none",
      });
      const dot = document.createElement("div");
      dot.className = "manual-mark";
      dot.textContent = String(b.n);
      Object.assign(dot.style, {
        position: "fixed", left: `${Math.max(2, b.x - 14)}px`, top: `${Math.max(2, b.y - 14)}px`, width: "22px", height: "22px",
        borderRadius: "50%", background: "#e11d48", color: "#fff", font: "bold 13px/22px sans-serif", textAlign: "center",
        zIndex: 100000, pointerEvents: "none", boxShadow: "0 0 0 2px #fff",
      });
      document.body.append(ring, dot);
    }
  }, boxes);
}
async function unmark(page) {
  await page.evaluate(() => document.querySelectorAll(".manual-mark").forEach((e) => e.remove()));
}
const shots = [];
/** 저장. clip: locator(그 영역) 또는 없음(화면 전체) */
async function shot(page, name, { marks = [], clip = null, full = false, pad = 8 } = {}) {
  await prep(page);
  await page.waitForTimeout(250);
  if (marks.length) await mark(page, marks);
  const path = join(OUT, `${name}.jpg`);
  if (clip) {
    // 화면 밖까지 이어지는 영역도 찍도록 페이지 좌표로
    const b = await clip.first().boundingBox();
    const { sx, sy, w } = await page.evaluate(() => ({ sx: scrollX, sy: scrollY, w: document.documentElement.clientWidth }));
    const x = Math.max(0, b.x - pad);
    const y = Math.max(0, b.y - pad);
    await page.screenshot({ path, type: "jpeg", quality: 82, fullPage: true, clip: { x: x + sx, y: y + sy, width: Math.min(w - x, b.width + pad * 2), height: b.height + pad * 2 } });
  } else await page.screenshot({ path, type: "jpeg", quality: 82, fullPage: full });
  await unmark(page);
  shots.push(name);
  console.log("  ✓", name);
}

/** 가짜 공연장 도면 (회관 도면 대신): 무대·객석 사각형만 그린 PNG */
async function fakeDrawing(browser) {
  const p = await browser.newPage();
  const buf = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1800;
    c.height = 1200;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 1800, 1200);
    g.strokeStyle = "#222";
    g.lineWidth = 6;
    g.strokeRect(250, 80, 1300, 620); // 무대
    g.lineWidth = 2;
    for (let x = 270; x < 1540; x += 60) {
      g.beginPath();
      g.moveTo(x, 90);
      g.lineTo(x, 690);
      g.strokeStyle = "#ddd";
      g.stroke();
    }
    g.strokeStyle = "#222";
    g.lineWidth = 4;
    g.strokeRect(300, 800, 1200, 340); // 객석
    g.fillStyle = "#333";
    g.font = "48px serif";
    g.fillText("STAGE (예시 도면)", 720, 400);
    g.fillText("AUDIENCE", 800, 990);
    return c.toDataURL("image/png");
  });
  await p.close();
  return Buffer.from(buf.split(",")[1], "base64");
}

/** 그 요소가 화면 맨 위에 오게 */
async function toTop(loc, offset = 16) {
  await loc.first().evaluate((e, o) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - o), offset);
  await page.waitForTimeout(200);
}

/* ───── 장면 ───── */
const scenes = [];
const scene = (name, fn) => scenes.push({ name, fn });

let ctx;
let page;
let showUrl = "";
const at = (path) => `${BASE}${path}`;
const showId = () => new URL(showUrl).searchParams.get("id");

scene("start", async () => {
  await page.goto(at("/"));
  await page.getByText("OnePatch 시작하기").waitFor();
  await shot(page, "01-welcome", { clip: page.getByRole("dialog"), pad: 16, marks: [[page.getByRole("button", { name: "샘플 Show 열기" }), 1]] });
  await page.getByRole("button", { name: "샘플 Show 열기" }).click();
  await page.waitForURL(/show\?id=/);
  showUrl = page.url();
  await page.goto(at("/"));
  await page.getByText("샘플 — 5인조").first().waitFor();
  await shot(page, "02-list", {
    marks: [
      [page.getByRole("button", { name: /^새 Show/ }), 1],
      [page.getByRole("button", { name: /템플릿으로 새 Show/ }), 2],
      [page.getByRole("button", { name: /DM7 파일에서 새 Show/ }), 3],
      [page.getByRole("button", { name: /^전체 백업/ }), 4],
    ],
  });
});

scene("newshow", async () => {
  await page.goto(at("/"));
  await page.getByRole("button", { name: /템플릿으로 새 Show/ }).click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "03-template-show", { clip: page.getByRole("dialog"), pad: 16 });
  await page.keyboard.press("Escape");
  await page.goto(showUrl);
  await page.getByRole("button", { name: /공연 정보/ }).first().click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "04-show-info", { clip: page.getByRole("dialog"), pad: 16 });
  await page.keyboard.press("Escape");
});

/** 버튼·링크·탭을 앞 글자로 찾기 */
const el = (text, root = null) => (root ?? page).locator('a, button, [role="tab"]').filter({ hasText: new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first();
const tab = (name) => page.getByRole("tab", { name: new RegExp(`^${name}`) }).first();
const goShow = async (t = "인풋") => {
  await page.goto(showUrl);
  await tab("인풋").waitFor();
  await tab(t).click();
  await page.waitForTimeout(300);
};
/** 표의 칸(글자)을 눌러 새 값 입력 */
async function editCell(text, value) {
  await page.locator("td", { hasText: new RegExp(`^${text}$`) }).first().click();
  await page.keyboard.type(value);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(200);
}

scene("inputs", async () => {
  await goShow();
  await shot(page, "05-show", {
    marks: [
      [el("공연 정보"), 1],
      [tab("인풋"), 2],
      [el("출력·인쇄"), 3],
      [el("콘솔 내보내기"), 4],
      [el("크루 공유"), 5],
      [el("버전 저장"), 6],
      [page.getByRole("link", { name: "사용 매뉴얼" }), 7],
    ],
  });
  // 툴바 (여러 행 선택)
  await page.locator("td", { hasText: /^Kick In$/ }).first().click();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await shot(page, "06-toolbar", {
    clip: el("누르기 입력").locator("xpath=ancestor::div[.//select][1]"),
    marks: [
      [el("누르기 입력"), 1],
      [el("템플릿"), 2],
      [el("행 삽입"), 3],
      [page.locator("select").filter({ hasText: "컬러…" }), 4],
      [page.locator("select").filter({ hasText: "마이크/DI…" }), 5],
      [page.locator("select").filter({ hasText: "자동 패치…" }), 6],
    ],
  });
  await page.keyboard.press("Escape");
  // 누르기 입력은 새 Show에서 (샘플은 그대로 두기)
  await page.goto(at("/"));
  await el("새 Show").click();
  const name = page.locator("tr input").first();
  await name.waitFor();
  await name.fill("예시 공연");
  await name.press("Enter");
  await page.locator("tr", { hasText: "예시 공연" }).getByText("열기").click();
  await page.waitForURL(/show\?id=/);
  await tab("인풋").waitFor();
  await el("누르기 입력").click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "07-pick-source", { clip: page.getByRole("dialog"), pad: 12 });
  await page.getByRole("dialog").getByPlaceholder("소스 검색 또는 직접 입력").fill("Snare");
  await page.waitForTimeout(200);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await shot(page, "08-pick-mic", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  await shot(page, "08b-pick-result", { clip: page.locator("table").first(), pad: 4 });
  // 블록 템플릿
  await goShow();
  await page.locator("td", { hasText: /^Bass DI$/ }).first().click();
  await page.keyboard.press("Escape");
  await el("템플릿").click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "09-block-template", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Escape");
});

scene("outputs", async () => {
  await goShow("아웃풋");
  await shot(page, "10-outputs");
  // 버스 이름 프리셋: Aux 1 번호 칸
  await page.locator("td", { hasText: /^Aux 1$|^Mix 1$|^1$/ }).first().click();
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  if (await page.getByRole("dialog").count()) await shot(page, "11-bus-preset", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Escape");
  await goShow("아웃풋");
  await page.locator("td", { hasText: /^Rio3224 5-6$/ }).first().click();
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  if (await page.getByRole("dialog").count()) await shot(page, "12-out-port", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Escape");
});

scene("groups", async () => {
  await goShow("DCA");
  await shot(page, "13-groups");
});

scene("patch", async () => {
  await goShow("패치");
  await shot(page, "14-patch", { marks: [[page.locator("select").filter({ hasText: "기종으로 박스 추가" }), 1], [el("빈 포트에 순서대로 배정"), 2]] });
  await toTop(page.getByText("패치 현황판").first());
  await shot(page, "15-patchboard");
});

scene("issues", async () => {
  await goShow();
  await editCell("Rio3224 2", "Rio3224 1");
  await page.getByText("오류 검사").first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press("Escape");
  await shot(page, "16-issues", { clip: page.locator('section[aria-label="오류 검사"]'), pad: 6 });
  await el("실행 취소").click();
  await page.waitForTimeout(300);
});

scene("plot", async ({ browser }) => {
  const png = await fakeDrawing(browser);
  await goShow("배치도");
  await shot(page, "17-plot-start");
  await el("도면 올리기").click();
  await page.getByRole("dialog").locator("input[type=file]").setInputFiles({ name: "예시-도면.png", mimeType: "image/png", buffer: png });
  await page.getByText(/저장 \d+×\d+px/).waitFor();
  await shot(page, "18-plot-setup", { clip: page.getByRole("dialog"), pad: 8, marks: [[page.getByRole("button", { name: "객석이 이쪽" }).first(), 1], [page.getByRole("dialog").getByText("공연장으로 저장").first(), 2], [page.getByRole("button", { name: "적용" }), 3]] });
  await page.getByRole("button", { name: "적용" }).click();
  await page.waitForTimeout(400);
  const svg = page.locator("svg.touch-none").first();
  const bb = await svg.boundingBox();
  const pt = (fx, fy) => [bb.x + bb.width * fx, bb.y + bb.height * fy];
  const place = [["드럼", 0.5, 0.3], ["Bass", 0.33, 0.42], ["Gt./Vo.", 0.67, 0.42], ["건반", 0.68, 0.25], ["Vocal", 0.5, 0.55], ["MC", 0.3, 0.58], ["Rio3224", 0.26, 0.22], ["Rio1608", 0.74, 0.58]];
  await shot(page, "19-plot-unplaced", { marks: [[page.locator("aside li", { hasText: "드럼" }).getByRole("button").first(), 1]] });
  for (const [name, fx, fy] of place) {
    await page.locator("aside li", { hasText: name }).getByRole("button").first().click();
    await page.mouse.click(...pt(fx, fy));
  }
  await page.mouse.click(...pt(0.5, 0.3));
  await page.waitForTimeout(300);
  await shot(page, "20-plot-placed", { marks: [[page.locator("select").filter({ hasText: "채널 번호" }), 1], [el("펼치기"), 2]] });
  await el("펼치기").click();
  await page.locator("select").filter({ hasText: "채널 번호" }).selectOption("both");
  await page.waitForTimeout(300);
  await shot(page, "21-plot-expanded");
  await el("접기").click();
  await page.locator("select").filter({ hasText: "채널 번호" }).selectOption("channel");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
});

scene("library", async () => {
  await page.goto(at("/library"));
  await page.getByText("내 장비·소스").first().waitFor();
  await shot(page, "22-library");
  const t = page.getByRole("tab", { name: /소스/ });
  if (await t.count()) {
    await t.first().click();
    await page.waitForTimeout(300);
    await shot(page, "23-library-sources");
  }
});

scene("versions", async () => {
  await goShow();
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("v");
  await page.getByRole("dialog").waitFor();
  await page.getByRole("dialog").locator("input").first().fill("v1 사전 배포");
  await shot(page, "24-version-save", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  await editCell("SN Top", "SN Top2");
  await editCell("Electric Guitar 2", "E.Gtr Amp 2");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await page.keyboard.press("v");
  await page.getByRole("dialog").locator("input").first().fill("v2 리허설 후");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  await page.goto(at(`/show/versions?id=${showId()}`));
  await page.getByText("저장한 버전").first().waitFor();
  await page.waitForTimeout(500);
  await shot(page, "25-versions");
});

async function printDoc(name, file, opts = {}) {
  await el(name).click();
  await page.waitForTimeout(700);
  await shot(page, file, opts);
}
scene("print", async () => {
  await page.goto(at(`/show/print?id=${showId()}`));
  await el("인풋리스트").waitFor();
  await page.waitForTimeout(800);
  await shot(page, "26-print", { marks: [[el("인풋리스트"), 1], [el("인쇄 / PDF 저장"), 2], [el("엑셀"), 3]] });
  await el("인쇄 / PDF 저장").click();
  await page.getByRole("dialog").waitFor();
  await shot(page, "27-print-ask", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Escape");
  await printDoc("패치 시트", "28-print-patch");
  await printDoc("배치도", "29-print-plot");
  await printDoc("48V 체크리스트", "30-print-phantom");
  await printDoc("장비 집계표", "31-print-summary");
  await printDoc("콘솔 스트립 라벨", "32-print-strip");
  await printDoc("멀티케이블 라벨", "33-print-cable");
  await printDoc("콘솔 할 일", "34-print-tasks");
  await printDoc("변경분", "35-print-changes");
  await printDoc("아웃풋 리스트", "36-print-outputs");
});

scene("console", async () => {
  if (!existsSync(DM7_BASE)) return console.log("  (DM7 기준 파일 없음 — 건너뜀)");
  await page.goto(at(`/show/console?id=${showId()}`));
  await page.getByText("1. 기준 파일").waitFor();
  await page.locator("input[type=file]").first().setInputFiles(DM7_BASE);
  await page.getByText("형식 버전").first().waitFor();
  await page.waitForTimeout(800);
  await shot(page, "37-console-top");
  await toTop(page.getByText("3. 바꿀 항목"));
  await shot(page, "38-console-items");
  await toTop(page.getByText("5. 결과 요약과 내려받기"));
  await shot(page, "39-console-summary");
  await page.getByText("OnePatch에 없는 출력은 비우기").click();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: /내려받기/ }).first().click();
  const file = join(tmpdir(), "2026-12-24_샘플_DM7_v1.dmxf");
  await (await dl).saveAs(file);
  // 콘솔에서 이름을 고친 것처럼: Show의 짧은 이름을 바꾼 뒤 내보낸 파일과 비교 (6번)
  await goShow();
  await page.locator("td", { hasText: /^Kick Out$/ }).nth(1).click();
  await page.keyboard.type("Kick Sub");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.goto(at(`/show/console?id=${showId()}`));
  await page.getByText("6. 콘솔에서 고친 내용 가져오기").scrollIntoViewIfNeeded();
  const pull = page.locator("section", { hasText: "6. 콘솔에서 고친 내용 가져오기" });
  await pull.locator("input[type=file]").setInputFiles(file);
  await page.waitForTimeout(800);
  await shot(page, "40-console-pull", { clip: pull, pad: 4 });
  await goShow();
  await page.locator("td", { hasText: /^Kick Sub$/ }).first().click();
  await page.keyboard.type("Kick Out");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  // 목록: DM7 파일에서 새 Show
  await page.goto(at("/"));
  await el("DM7 파일에서 새 Show").click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("dialog").locator("input[type=file]").setInputFiles(file);
  await page.waitForTimeout(800);
  await shot(page, "41-dm7-import", { clip: page.getByRole("dialog"), pad: 8 });
  await page.keyboard.press("Escape");
});

scene("share", async ({ browser }) => {
  await page.goto(at(`/show/share?id=${showId()}`));
  await page.getByRole("button", { name: /공유 시작/ }).click();
  await page.getByText("공유를 시작했습니다").waitFor({ timeout: 20000 });
  const crewUrl0 = (await page.locator(".font-mono").first().textContent()).trim();
  await page.locator(".font-mono").first().evaluate((e, u) => (e.textContent = u), crewUrl0.replace(BASE, "https://onepatch-pi.vercel.app"));
  await shot(page, "42-share", { marks: [[page.getByRole("img", { name: /QR/ }), 1], [el("링크 복사"), 2], [page.getByText("도면 이미지 포함"), 3], [page.getByRole("button", { name: /공유 업데이트/ }), 4]] });
  const crewUrl = crewUrl0;
  const phone = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2, locale: "ko-KR" });
  const c = await phone.newPage();
  await c.goto(crewUrl);
  await c.getByRole("tablist", { name: "역할" }).waitFor();
  await prep(c);
  await c.screenshot({ path: join(OUT, "43-crew.jpg"), type: "jpeg", quality: 80 });
  shots.push("43-crew");
  await c.getByRole("tab", { name: /모니터/ }).click();
  await c.waitForTimeout(300);
  await c.screenshot({ path: join(OUT, "44-crew-monitor.jpg"), type: "jpeg", quality: 80 });
  shots.push("44-crew-monitor");
  const sec = c.locator("section", { hasText: "두 손가락으로 확대" });
  if (await sec.count()) {
    await sec.scrollIntoViewIfNeeded();
    await c.waitForTimeout(800);
    await c.screenshot({ path: join(OUT, "45-crew-plot.jpg"), type: "jpeg", quality: 80 });
    shots.push("45-crew-plot");
  }
  console.log("  ✓ 43~45 크루 화면");
  await phone.close();
  // 공유 중지 (시험 저장소 정리)
  page.once("dialog", (d) => d.accept());
  await el("공유 중지").click();
  await page.waitForTimeout(500);
});

scene("backup", async () => {
  await page.goto(at("/"));
  const dl = page.waitForEvent("download");
  await el("전체 백업").click();
  const file = join(tmpdir(), "manual-backup.json");
  await (await dl).saveAs(file);
  const fc = page.waitForEvent("filechooser");
  await el("백업 가져오기").click();
  await (await fc).setFiles(file);
  await page.getByRole("dialog").waitFor();
  await shot(page, "46-backup-import", { clip: page.getByRole("dialog"), pad: 12 });
  await page.keyboard.press("Escape");
});

/* ───── 실행 ───── */
await startServer();
const browser = await launchBrowser();
ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 1, locale: "ko-KR" });
page = await ctx.newPage();
page.on("pageerror", (e) => console.warn("  ! 페이지 오류:", String(e)));
let failed = 0;
for (const s of scenes) {
  if (only.length && !only.some((o) => s.name.includes(o)) && s.name !== "start") continue;
  console.log(`· ${s.name}`);
  try {
    await s.fn({ browser });
  } catch (e) {
    failed++;
    console.error(`  ✗ ${s.name}: ${String(e).split("\n")[0]}`);
    await page.screenshot({ path: join(tmpdir(), `manual-fail-${s.name}.png`) }).catch(() => {});
  }
}
await browser.close();
server?.kill();
rmSync(shareDir, { recursive: true, force: true });
console.log(`캡처 ${shots.length}장 → docs/manual/img${failed ? ` · 실패한 장면 ${failed}개` : ""}`);
process.exitCode = failed ? 1 : 0;
