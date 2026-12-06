/**
 * 매뉴얼 원본(docs/manual/*.md) → HTML. 매뉴얼에 쓰는 만큼만 다루는 작은 변환기 (외부 라이브러리 없음).
 *
 * 다루는 것
 *   --- 머리 정보(key: value) ---
 *   # / ## / ### 제목 {#id}          (id가 없으면 차례 번호)
 *   - 목록, 1. 번호 목록 (시작 번호 유지, 2칸 이상 들여 쓰면 한 단계 안쪽)
 *   | 표 |  (둘째 줄은 |---|)
 *   > 알림 상자 (⚠로 시작하면 경고)
 *   ![설명](img/x.jpg){w=60 float}  — 한 줄에 하나, 그림과 설명
 *   < 로 시작하는 줄은 HTML 그대로
 *   글 안: **굵게**, `키`(→ <kbd>), [글](#id 또는 주소)
 */

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inline(text) {
  const codes = [];
  let s = text.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => `<a href="${href}">${t}</a>`);
  s = s.replace(/(^|[\s(（])(https?:\/\/[^\s<)]+)/g, (_, pre, url) => `${pre}<a href="${url}">${url}</a>`);
  s = s.replace(/<b>(https?:\/\/[^<]+)<\/b>/g, '<b><a href="$1">$1</a></b>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<kbd>${esc(codes[Number(i)])}</kbd>`);
}

/** 제목 글에서 id·번호를 뗀 순수 글 */
const headingParts = (raw) => {
  const m = raw.match(/^(.*?)\s*\{#([\w-]+)\}\s*$/);
  return m ? { text: m[1], id: m[2] } : { text: raw, id: null };
};

export function parseManual(src) {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const meta = {};
  let i = 0;
  if (lines[0] === "---") {
    for (i = 1; i < lines.length && lines[i] !== "---"; i++) {
      const m = lines[i].match(/^(\w+):\s*(.*)$/);
      if (m) meta[m[1]] = m[2];
    }
    i++;
  }
  const out = [];
  const toc = [];
  const ids = new Set();
  const images = [];
  let auto = 0;
  let para = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    // 빈 줄
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    // 제목
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) {
      flush();
      const level = h[1].length;
      const { text, id: given } = headingParts(h[2]);
      const id = given ?? `s${++auto}`;
      if (ids.has(id)) throw new Error(`제목 id가 겹칩니다: ${id}`);
      ids.add(id);
      if (level <= 2) toc.push({ level, id, text });
      out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      i++;
      continue;
    }
    // 그림
    const img = line.match(/^!\[([^\]]*)\]\(([^)]+)\)(?:\{([^}]*)\})?\s*$/);
    if (img) {
      flush();
      const opts = img[3] ?? "";
      const w = opts.match(/w=(\d+)/)?.[1];
      const float = /\bfloat\b/.test(opts);
      images.push(img[2]);
      out.push(
        `<figure class="${float ? "float" : ""}"${w ? ` style="--w:${w}%"` : ""}><img src="${esc(img[2])}" alt="${esc(img[1])}" loading="lazy"><figcaption>${inline(img[1])}</figcaption></figure>`,
      );
      i++;
      continue;
    }
    // 표
    if (line.startsWith("|")) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(rows[1] && /^\|[\s|:-]+\|?$/.test(rows[1]) ? 2 : 1).map(cells);
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
      continue;
    }
    // 알림 상자
    if (line.startsWith(">")) {
      flush();
      const buf = [];
      while (i < lines.length && lines[i].startsWith(">")) buf.push(lines[i++].replace(/^>\s?/, ""));
      const text = buf.join(" ");
      out.push(`<aside class="note${text.startsWith("⚠") ? " warn" : ""}">${inline(text)}</aside>`);
      continue;
    }
    // 목록
    if (/^(\s*)([-*]|\d+\.)\s+/.test(line)) {
      flush();
      const items = [];
      while (i < lines.length && /^(\s*)([-*]|\d+\.)\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        items.push({ depth: m[1].length >= 2 ? 1 : 0, ordered: m[2] !== "-" && m[2] !== "*", n: parseInt(m[2], 10), text: m[3] });
        i++;
      }
      out.push(renderList(items));
      continue;
    }
    // HTML 그대로
    if (line.startsWith("<")) {
      flush();
      out.push(line);
      i++;
      continue;
    }
    para.push(line.trim());
    i++;
  }
  flush();
  return { meta, html: out.join("\n"), toc, ids, images };
}

function renderList(items) {
  let html = "";
  let k = 0;
  const open = (it) => (it.ordered ? `<ol${it.n !== 1 ? ` start="${it.n}"` : ""}>` : "<ul>");
  const close = (it) => (it.ordered ? "</ol>" : "</ul>");
  const top = items[0];
  html += open(top);
  while (k < items.length) {
    const it = items[k++];
    html += `<li>${inline(it.text)}`;
    if (items[k]?.depth === 1) {
      const sub = items[k];
      html += open(sub);
      while (items[k]?.depth === 1) html += `<li>${inline(items[k++].text)}</li>`;
      html += close(sub);
    }
    html += "</li>";
  }
  return html + close(top);
}
