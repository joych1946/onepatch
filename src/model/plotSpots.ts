/**
 * 배치도의 자리·표지 계산 — 순수 함수.
 * - 자리 초안: 인풋리스트의 연주자/파트 → 악기군(내 라이브러리) → 소스명 순서로 묶는다.
 * - 번호 표시: 채널 번호 / 스테이지박스 포트 / 둘 다. 이어지는 번호는 범위(1–8), 떨어지면 나열.
 * - 편집: 놓기·옮기기·배치 해제, 합치기·나누기·채널 옮기기, 펼치기, 메모·선·사각형, 정렬, 크기.
 * 표지 키: "spot:<id>" 자리(펼쳤으면 이름표) · "ch:<자리id>:<채널id>" 펼친 채널 · "box:<박스id>" · "text:" · "line:" · "rect:"
 */
import { newId } from "./factory";
import type { InputChannel, PortRef, Show } from "./schema";
import type { PlotPoint, PlotSpot, StagePlot } from "./stagePlotSchema";
import { plotUnitOf } from "./stagePlot";

/* ───────────── 번호 ───────────── */

/** [1,2,3,4,7,9,10] → "1–4, 7, 9–10" */
export function formatNumberList(nums: number[]): string {
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(j > i ? `${sorted[i]}–${sorted[j]}` : String(sorted[i]));
    i = j + 1;
  }
  return parts.join(", ");
}

/** 포트 묶음 이름과 번호 ("Rio3224", 3) — 번호가 없는 기타 포트는 n = null */
function portGroup(p: PortRef, show: Pick<Show, "stageBoxes">): { group: string; n: number | null } {
  switch (p.kind) {
    case "stagebox":
      return { group: show.stageBoxes.find((b) => b.id === p.stageBoxId)?.name ?? "?", n: p.port };
    case "local":
      return { group: "OMNI", n: p.port };
    case "dante":
      return { group: "Dante", n: p.port };
    case "other":
      return { group: p.label || "기타", n: null };
  }
}

/** 채널들의 포트를 묶음별 범위로: ["Rio3224 1–10", "Rio1608 1–2"] (패치 안 한 채널은 "패치 없음 n") */
export function portRanges(show: Pick<Show, "stageBoxes">, chans: InputChannel[]): string[] {
  const groups = new Map<string, number[]>();
  const others: string[] = [];
  let none = 0;
  for (const c of chans) {
    if (!c.port) {
      none++;
      continue;
    }
    const g = portGroup(c.port, show);
    if (g.n === null) others.push(g.group);
    else groups.set(g.group, [...(groups.get(g.group) ?? []), g.n]);
  }
  return [
    ...[...groups].map(([g, ns]) => `${g} ${formatNumberList(ns)}`),
    ...[...new Set(others)],
    ...(none ? [`패치 없음 ${none}`] : []),
  ];
}

export const portText = (show: Pick<Show, "stageBoxes">, c: InputChannel) => {
  if (!c.port) return "—";
  const g = portGroup(c.port, show);
  return g.n === null ? g.group : `${g.group} ${g.n}`;
};

/** 자리의 번호 줄 */
export function spotNumberLines(show: Pick<Show, "stageBoxes">, chans: InputChannel[], mode: StagePlot["numberMode"]): string[] {
  if (!chans.length) return ["채널 없음"];
  const ch = `Ch ${formatNumberList(chans.map((c) => c.number))}`;
  if (mode === "channel") return [ch];
  const ports = portRanges(show, chans);
  return mode === "port" ? ports : [ch, ...ports];
}

/** 자리의 채널 (인풋리스트 순서, 지운 채널은 빠진다) */
export function spotChannels(show: Pick<Show, "inputs">, spot: PlotSpot): InputChannel[] {
  const ids = new Set(spot.channelIds);
  return show.inputs.filter((c) => ids.has(c.id)).sort((a, b) => a.number - b.number);
}

/** 어느 자리에도 없는 채널 (새로 추가한 채널 등) */
export function looseChannels(show: Pick<Show, "inputs">, plot: StagePlot): InputChannel[] {
  const used = new Set(plot.spots.flatMap((s) => s.channelIds));
  return show.inputs.filter((c) => !used.has(c.id));
}

/* ───────────── 자리 초안 ───────────── */

const key = (s: string) => s.trim().toLowerCase();
/** "Overhead L" → "Overhead", "Keys 1 R" → "Keys 1" */
const baseSource = (s: string) => s.trim().replace(/\s+[LR]$/i, "").trim() || s.trim();

const newSpot = (name: string, channelIds: string[]): PlotSpot => ({
  id: newId(),
  name,
  channelIds,
  pos: null,
  expanded: false,
  chPos: {},
  scale: 1,
  font: 1,
});

/**
 * 자리 초안 (아직 자리에 없는 채널만). 묶는 기준: 연주자/파트 칸 → 내 라이브러리 악기군 → 소스명(L/R 뗀 것).
 * 이름은 묶인 채널 중 알아본 것(2개 이상)이 모두 한 악기군이면 그 이름("드럼"), 아니면 연주자/파트, 소스명.
 * 같은 이름의 자리가 이미 있으면 그 자리에 더한다. 새 자리는 배치 안 된 상태(pos null).
 */
export function draftSpots(show: Pick<Show, "inputs">, plot: StagePlot, groupOf: (source: string) => string | null = () => null): StagePlot {
  const loose = looseChannels(show, plot).sort((a, b) => a.number - b.number);
  if (!loose.length) return plot;
  const buckets = new Map<string, { label: string; chans: InputChannel[] }>();
  for (const c of loose) {
    const perf = c.performer.trim();
    const grp = perf ? null : groupOf(c.source);
    const label = perf || grp || baseSource(c.source) || `Ch ${c.number}`;
    const k = key(label);
    const b = buckets.get(k) ?? { label, chans: [] };
    b.chans.push(c);
    buckets.set(k, b);
  }
  const spots = plot.spots.slice();
  for (const { label, chans } of buckets.values()) {
    const known = chans.map((c) => groupOf(c.source)).filter(Boolean) as string[];
    const groups = new Set(known);
    // 한 채널만 알아본 경우(예: FOH의 Talkback)는 연주자/파트 이름이 더 정확하다
    const name = groups.size === 1 && (known.length >= 2 || !chans[0].performer.trim()) ? known[0] : label;
    const same = spots.findIndex((s) => key(s.name) === key(name));
    if (same >= 0) spots[same] = { ...spots[same], channelIds: [...spots[same].channelIds, ...chans.map((c) => c.id)] };
    else spots.push(newSpot(name, chans.map((c) => c.id)));
  }
  return { ...plot, spots };
}

/** 지운 채널·스테이지박스를 배치도에서도 뺀다 (편집할 때 함께 정리) */
export function pruneStale(plot: StagePlot, show: Pick<Show, "inputs" | "stageBoxes">): StagePlot {
  const ch = new Set(show.inputs.map((c) => c.id));
  const box = new Set(show.stageBoxes.map((b) => b.id));
  const stale = plot.spots.some((s) => s.channelIds.some((id) => !ch.has(id))) || plot.boxes.some((b) => !box.has(b.stageBoxId));
  if (!stale) return plot;
  return {
    ...plot,
    spots: plot.spots.map((s) => (s.channelIds.every((id) => ch.has(id)) ? s : { ...s, channelIds: s.channelIds.filter((id) => ch.has(id)) })),
    boxes: plot.boxes.filter((b) => box.has(b.stageBoxId)),
  };
}

/* ───────────── 펼친 자리의 채널 표지 ───────────── */

/** 자리 아래에 4개씩 줄지어 (포트 표시는 글자가 길어 간격을 넓게). 옮기지 않은 표지는 늘 이 자리를 따른다. */
export function defaultChanPos(plot: StagePlot, spot: PlotSpot, index: number): PlotPoint {
  const u = plotUnitOf(plot.background);
  const p = spot.pos ?? { x: 0, y: 0 };
  const perRow = 4;
  const gap = u * (plot.numberMode === "channel" ? 3.4 : 7) * spot.scale;
  const row = Math.floor(index / perRow);
  const col = index % perRow;
  const n = Math.min(perRow, spot.channelIds.length - row * perRow);
  return { x: p.x + (col - (n - 1) / 2) * gap, y: p.y + u * 2.4 + row * gap };
}

export function chanPos(plot: StagePlot, spot: PlotSpot, chId: string, index: number): PlotPoint {
  return spot.chPos[chId] ?? defaultChanPos(plot, spot, index);
}

/* ───────────── 편집 ───────────── */

const mapSpot = (plot: StagePlot, id: string, fn: (s: PlotSpot) => PlotSpot): StagePlot => ({ ...plot, spots: plot.spots.map((s) => (s.id === id ? fn(s) : s)) });
const add = (p: PlotPoint, dx: number, dy: number) => ({ x: p.x + dx, y: p.y + dy });

export function placeSpot(plot: StagePlot, spotId: string, pos: PlotPoint): StagePlot {
  return mapSpot(plot, spotId, (s) => {
    // 펼친 채널 표지는 자리와 함께 옮긴다
    const d = s.pos ? { dx: pos.x - s.pos.x, dy: pos.y - s.pos.y } : null;
    return { ...s, pos, chPos: d ? Object.fromEntries(Object.entries(s.chPos).map(([k, p]) => [k, add(p, d.dx, d.dy)])) : {} };
  });
}

export function placeBox(plot: StagePlot, stageBoxId: string, pos: PlotPoint): StagePlot {
  const cur = plot.boxes.find((b) => b.stageBoxId === stageBoxId);
  return { ...plot, boxes: cur ? plot.boxes.map((b) => (b.stageBoxId === stageBoxId ? { ...b, pos } : b)) : [...plot.boxes, { stageBoxId, pos, scale: 1, font: 1 }] };
}

/** 자리 아닌 채널 하나로 새 자리 (놓을 위치가 있으면 놓는다) */
export function spotFromChannel(plot: StagePlot, ch: InputChannel, pos: PlotPoint | null): { plot: StagePlot; spotId: string } {
  const s = { ...newSpot(ch.source.trim() || `Ch ${ch.number}`, [ch.id]), pos };
  return { plot: { ...plot, spots: [...plot.spots, s] }, spotId: s.id };
}

/** 채널을 다른 자리로 (toSpotId = null이면 자리에서 빼기) */
export function moveChannel(plot: StagePlot, chId: string, toSpotId: string | null): StagePlot {
  return {
    ...plot,
    spots: plot.spots.map((s) => {
      const has = s.channelIds.includes(chId);
      if (s.id === toSpotId) return has ? s : { ...s, channelIds: [...s.channelIds, chId] };
      if (!has) return s;
      const { [chId]: _gone, ...chPos } = s.chPos;
      void _gone;
      return { ...s, channelIds: s.channelIds.filter((id) => id !== chId), chPos };
    }),
  };
}

/** 나누기: 고른 채널로 새 자리 (원래 자리 옆에 놓는다) */
export function splitSpot(plot: StagePlot, spotId: string, chIds: string[], name: string): { plot: StagePlot; spotId: string } {
  const from = plot.spots.find((s) => s.id === spotId);
  if (!from || !chIds.length) return { plot, spotId };
  const u = plotUnitOf(plot.background);
  const s = { ...newSpot(name, chIds.filter((id) => from.channelIds.includes(id))), pos: from.pos && { x: from.pos.x + u * 6, y: from.pos.y } };
  const rest = { ...from, channelIds: from.channelIds.filter((id) => !chIds.includes(id)) };
  return { plot: { ...plot, spots: [...plot.spots.map((x) => (x.id === spotId ? rest : x)), s] }, spotId: s.id };
}

/** 합치기: 첫 자리에 나머지 자리의 채널을 모은다 */
export function mergeSpots(plot: StagePlot, ids: string[]): StagePlot {
  const list = plot.spots.filter((s) => ids.includes(s.id));
  if (list.length < 2) return plot;
  const [first, ...rest] = list;
  const merged: PlotSpot = { ...first, pos: first.pos ?? rest.find((s) => s.pos)?.pos ?? null, channelIds: list.flatMap((s) => s.channelIds), chPos: Object.assign({}, ...list.map((s) => s.chPos)) };
  return { ...plot, spots: plot.spots.filter((s) => !rest.includes(s)).map((s) => (s.id === first.id ? merged : s)) };
}

export function setExpanded(plot: StagePlot, spotId: string, expanded: boolean): StagePlot {
  return mapSpot(plot, spotId, (s) => ({ ...s, expanded }));
}

export const keyKind = (k: string) => k.slice(0, k.indexOf(":"));
const keyId = (k: string) => k.slice(k.indexOf(":") + 1);

/** 표지들을 (dx, dy)만큼 */
export function moveItems(plot: StagePlot, keys: Iterable<string>, dx: number, dy: number, show?: Pick<Show, "inputs">): StagePlot {
  const ks = new Set(keys);
  if (!ks.size || (!dx && !dy)) return plot;
  const has = (kind: string, id: string) => ks.has(`${kind}:${id}`);
  return {
    ...plot,
    spots: plot.spots.map((s) => {
      const whole = has("spot", s.id);
      const chKeys = s.channelIds.filter((c) => ks.has(`ch:${s.id}:${c}`));
      if (!whole && !chKeys.length) return s;
      if (whole && !s.pos) return s;
      const order = show ? spotChannels(show, s).map((c) => c.id) : s.channelIds;
      const chPos = { ...s.chPos };
      for (const c of whole ? s.channelIds : chKeys) {
        if (whole && !chPos[c]) continue;
        chPos[c] = add(chanPos(plot, s, c, Math.max(0, order.indexOf(c))), dx, dy);
      }
      return { ...s, pos: whole && s.pos ? add(s.pos, dx, dy) : s.pos, chPos };
    }),
    boxes: plot.boxes.map((b) => (has("box", b.stageBoxId) ? { ...b, pos: add(b.pos, dx, dy) } : b)),
    texts: plot.texts.map((t) => (has("text", t.id) ? { ...t, pos: add(t.pos, dx, dy) } : t)),
    lines: plot.lines.map((l) => (has("line", l.id) ? { ...l, points: l.points.map((p) => add(p, dx, dy)) } : l)),
    rects: plot.rects.map((r) => (has("rect", r.id) ? { ...r, x: r.x + dx, y: r.y + dy } : r)),
  };
}

/**
 * Delete: 자리·스테이지박스는 배치 해제(목록으로), 펼친 채널 표지는 자리에서 빼기(배치 안 된 채널로),
 * 메모·선·사각형은 지우기.
 */
export function removeItems(plot: StagePlot, keys: Iterable<string>): StagePlot {
  const ks = new Set(keys);
  let p: StagePlot = {
    ...plot,
    spots: plot.spots.map((s) => (ks.has(`spot:${s.id}`) ? { ...s, pos: null } : s)),
    boxes: plot.boxes.filter((b) => !ks.has(`box:${b.stageBoxId}`)),
    texts: plot.texts.filter((t) => !ks.has(`text:${t.id}`)),
    lines: plot.lines.filter((l) => !ks.has(`line:${l.id}`)),
    rects: plot.rects.filter((r) => !ks.has(`rect:${r.id}`)),
  };
  for (const k of ks) {
    if (keyKind(k) !== "ch") continue;
    const [spotId, chId] = keyId(k).split(":");
    if (!ks.has(`spot:${spotId}`)) p = moveChannel(p, chId, null);
  }
  return p;
}

/** 크기(scale)·글자(font) 배율 바꾸기 */
export function scaleItems(plot: StagePlot, keys: Iterable<string>, what: "scale" | "font", k: number): StagePlot {
  const ks = new Set(keys);
  const clamp = (v: number) => Math.min(4, Math.max(0.4, Math.round(v * k * 100) / 100));
  const touchSpot = (s: PlotSpot) => ks.has(`spot:${s.id}`) || s.channelIds.some((c) => ks.has(`ch:${s.id}:${c}`));
  return {
    ...plot,
    spots: plot.spots.map((s) => (touchSpot(s) ? { ...s, [what]: clamp(s[what]) } : s)),
    boxes: plot.boxes.map((b) => (ks.has(`box:${b.stageBoxId}`) ? { ...b, [what]: clamp(b[what]) } : b)),
    texts: plot.texts.map((t) => (ks.has(`text:${t.id}`) ? { ...t, font: clamp(t.font) } : t)),
    rects: plot.rects.map((r) => {
      if (!ks.has(`rect:${r.id}`)) return r;
      if (what === "font") return { ...r, font: clamp(r.font) };
      const w = Math.max(1, r.w * k);
      const h = Math.max(1, r.h * k);
      return { ...r, x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
    }),
  };
}

/** 표지의 기준점 (정렬에 씀) */
export function itemPoint(plot: StagePlot, k: string, show?: Pick<Show, "inputs">): PlotPoint | null {
  const id = keyId(k);
  switch (keyKind(k)) {
    case "spot":
      return plot.spots.find((s) => s.id === id)?.pos ?? null;
    case "ch": {
      const [sid, cid] = id.split(":");
      const s = plot.spots.find((x) => x.id === sid);
      if (!s) return null;
      const order = show ? spotChannels(show, s).map((c) => c.id) : s.channelIds;
      return chanPos(plot, s, cid, Math.max(0, order.indexOf(cid)));
    }
    case "box":
      return plot.boxes.find((b) => b.stageBoxId === id)?.pos ?? null;
    case "text":
      return plot.texts.find((t) => t.id === id)?.pos ?? null;
    case "line": {
      const l = plot.lines.find((x) => x.id === id);
      return l ? { x: l.points.reduce((a, p) => a + p.x, 0) / l.points.length, y: l.points.reduce((a, p) => a + p.y, 0) / l.points.length } : null;
    }
    case "rect": {
      const r = plot.rects.find((x) => x.id === id);
      return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
    }
  }
  return null;
}

export type AlignMode = "row" | "column" | "spreadX" | "spreadY";
export const ALIGN_LABEL: Record<AlignMode, string> = { row: "가로 한 줄로", column: "세로 한 줄로", spreadX: "가로 간격 같게", spreadY: "세로 간격 같게" };

export type ItemSize = (key: string) => { w: number; h: number } | null;

/**
 * 정렬. 크기(sizeOf, 화면에 그린 상자 크기)를 보고 겹치지 않게 한다.
 * - 가로 한 줄로: 높이(y)를 같게, 왼쪽→오른쪽 순서를 지키며 겹치면 벌린다. 세로 한 줄로는 그 반대(위→아래).
 *   이미 같은 높이에 늘어선 것을 세로 한 줄로 하면 왼쪽부터 위→아래로 쌓인다.
 * - 간격 같게: 상자 사이 빈칸을 같게(양 끝 상자는 그대로). 빈칸이 모자라거나 한 줄에 겹쳐 있으면 최소 간격으로 가운데를 기준해 벌린다.
 */
export function alignItems(plot: StagePlot, keys: string[], mode: AlignMode, show?: Pick<Show, "inputs">, sizeOf: ItemSize = () => null): StagePlot {
  const u = plotUnitOf(plot.background);
  const pts = keys
    .map((k) => ({ k, p: itemPoint(plot, k, show), s: sizeOf(k) ?? { w: u * 4, h: u * 2 } }))
    .filter((x): x is { k: string; p: PlotPoint; s: { w: number; h: number } } => !!x.p);
  if (pts.length < 2) return plot;
  const main = mode === "row" || mode === "spreadX" ? "x" : "y";
  const cross = main === "x" ? "y" : "x";
  const len = (x: (typeof pts)[number]) => (main === "x" ? x.s.w : x.s.h);
  const gapMin = u * 1.2;
  const sorted = pts.slice().sort((a, b) => a.p[main] - b.p[main] || a.p[cross] - b.p[cross]);
  const target = new Map<string, PlotPoint>();

  if (mode === "row" || mode === "column") {
    const c = pts.reduce((a, x) => a + x.p[cross], 0) / pts.length;
    // 순서대로 놓되 앞 상자와 겹치면 민다
    const pos: number[] = [];
    sorted.forEach((x, i) => {
      const min = i ? pos[i - 1] + len(sorted[i - 1]) / 2 + gapMin + len(x) / 2 : -Infinity;
      pos.push(Math.max(x.p[main], min));
    });
    // 민 만큼 무리 전체의 가운데를 원래대로
    const shift = sorted.reduce((a, x) => a + x.p[main], 0) / sorted.length - pos.reduce((a, v) => a + v, 0) / pos.length;
    sorted.forEach((x, i) => target.set(x.k, { [main]: pos[i] + shift, [cross]: c } as unknown as PlotPoint));
  } else {
    if (pts.length < 3) return plot;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const lo = first.p[main] - len(first) / 2;
    const hi = last.p[main] + len(last) / 2;
    const total = sorted.reduce((a, x) => a + len(x), 0);
    let gap = (hi - lo - total) / (sorted.length - 1);
    let start = lo;
    if (gap < gapMin) {
      gap = gapMin;
      start = (lo + hi) / 2 - (total + gap * (sorted.length - 1)) / 2;
    }
    let at = start;
    for (const x of sorted) {
      target.set(x.k, { [main]: at + len(x) / 2, [cross]: x.p[cross] } as unknown as PlotPoint);
      at += len(x) + gap;
    }
  }
  let out = plot;
  for (const { k, p } of pts) {
    const t = target.get(k)!;
    if (t.x !== p.x || t.y !== p.y) out = moveItems(out, [k], t.x - p.x, t.y - p.y, show);
  }
  return out;
}

/* ───────────── 메모·선·사각형 ───────────── */

export function addText(plot: StagePlot, pos: PlotPoint, text: string): { plot: StagePlot; key: string } {
  const id = newId();
  return { plot: { ...plot, texts: [...plot.texts, { id, pos, text, font: 1 }] }, key: `text:${id}` };
}
export function addLine(plot: StagePlot, points: PlotPoint[], dashed = false): { plot: StagePlot; key: string } {
  const id = newId();
  return { plot: { ...plot, lines: [...plot.lines, { id, points, dashed }] }, key: `line:${id}` };
}
export function addRect(plot: StagePlot, a: PlotPoint, b: PlotPoint, label = ""): { plot: StagePlot; key: string } {
  const id = newId();
  const r = { id, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(1, Math.abs(b.x - a.x)), h: Math.max(1, Math.abs(b.y - a.y)), label, font: 1 };
  return { plot: { ...plot, rects: [...plot.rects, r] }, key: `rect:${id}` };
}
