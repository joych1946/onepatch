/**
 * 배치도 계산 — 순수 함수. 도면 돌리기·자르기, 방향 표기, 공연장(내 라이브러리) 저장·적용.
 * 좌표계는 stagePlotSchema.ts 머리말 참고.
 */
import type { Show } from "./schema";
import type { AudienceSide, PlotBackground, PlotPoint, StagePlot, Venue } from "./stagePlotSchema";

/** 도면 없이 빈 무대로 시작할 때의 배치 공간 (가로 16 : 세로 10) */
export const EMPTY_STAGE = { w: 1600, h: 1000 } as const;
export const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 } as const;

/** 원본 도면의 객석 쪽 → 아래로 오게 하는 회전 (도, 시계 방향 +) */
export const AUDIENCE_TURN: Record<AudienceSide, number> = { bottom: 0, right: 90, top: 180, left: -90 };
export const AUDIENCE_LABEL: Record<AudienceSide, string> = { bottom: "아래", right: "오른쪽", top: "위", left: "왼쪽" };

/** 보이는 그림을 시계 방향(+1)·반시계 방향(-1)으로 90° 돌렸을 때의 객석 쪽 */
export function turnAudience(side: AudienceSide, dir: 1 | -1): AudienceSide {
  const order: AudienceSide[] = ["bottom", "right", "top", "left"];
  return order[(order.indexOf(side) + (dir === 1 ? 1 : 3)) % 4];
}

export const rotationOf = (bg: Pick<PlotBackground, "audience" | "fine">) => AUDIENCE_TURN[bg.audience] + bg.fine;

/** w×h 사각형을 deg만큼 돌렸을 때 감싸는 사각형 */
export function rotatedSize(w: number, h: number, deg: number): { w: number; h: number } {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  // 90° 단위에서 생기는 아주 작은 오차는 버린다
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { w: round(w * c + h * s), h: round(w * s + h * c) };
}

/** 배치 공간 크기 */
export function plotSpace(bg: PlotBackground | null): { w: number; h: number } {
  return bg ? rotatedSize(bg.width, bg.height, rotationOf(bg)) : { ...EMPTY_STAGE };
}

/** 보여 줄 영역 (자른 부분, 배치 공간 단위) */
export function viewRect(bg: PlotBackground | null): { x: number; y: number; w: number; h: number } {
  const sp = plotSpace(bg);
  const c = bg?.crop ?? FULL_CROP;
  return { x: c.x * sp.w, y: c.y * sp.h, w: c.w * sp.w, h: c.h * sp.h };
}

/** 글자·표지 기본 크기: 보이는 영역 긴 변의 1/70 */
export const plotUnit = (vb: { w: number; h: number }) => Math.max(vb.w, vb.h) / 70;
export const plotUnitOf = (bg: PlotBackground | null) => plotUnit(viewRect(bg));

export function createStagePlot(background: PlotBackground | null = null): StagePlot {
  return { background, spots: [], boxes: [], texts: [], lines: [], rects: [], numberMode: "channel", sideFlip: false, sideEn: true };
}

/* ───────────── 도면 바꾸기: 놓은 것의 위치를 새 배치 공간으로 옮긴다 ───────────── */

/**
 * 점 이동 함수. 같은 도면을 다시 돌렸으면 중심을 기준으로 함께 돌리고(도면 위 자리가 그대로),
 * 다른 도면이거나 빈 무대와 오가면 비율로 옮긴다(가운데 자리는 가운데에).
 */
export function pointMapper(from: PlotBackground | null, to: PlotBackground | null): (p: PlotPoint) => PlotPoint {
  const a = plotSpace(from);
  const b = plotSpace(to);
  if (from && to && from.image === to.image && from.width === to.width && from.height === to.height) {
    const d = ((rotationOf(to) - rotationOf(from)) * Math.PI) / 180;
    const cos = Math.cos(d);
    const sin = Math.sin(d);
    return (p) => {
      const vx = p.x - a.w / 2;
      const vy = p.y - a.h / 2;
      return { x: b.w / 2 + vx * cos - vy * sin, y: b.h / 2 + vx * sin + vy * cos };
    };
  }
  return (p) => ({ x: (p.x / a.w) * b.w, y: (p.y / a.h) * b.h });
}

/** 도면을 바꾸거나 다시 맞춘다 (놓은 것은 도면을 따라 옮겨진다) */
export function setBackground(plot: StagePlot, bg: PlotBackground | null): StagePlot {
  const map = pointMapper(plot.background, bg);
  const turned = plot.background && bg && Math.abs(Math.abs(((rotationOf(bg) - rotationOf(plot.background)) % 180 + 180) % 180) - 90) < 1;
  return {
    ...plot,
    background: bg,
    spots: plot.spots.map((s) => ({
      ...s,
      pos: s.pos && map(s.pos),
      chPos: Object.fromEntries(Object.entries(s.chPos).map(([k, p]) => [k, map(p)])),
    })),
    boxes: plot.boxes.map((b) => ({ ...b, pos: map(b.pos) })),
    texts: plot.texts.map((t) => ({ ...t, pos: map(t.pos) })),
    lines: plot.lines.map((l) => ({ ...l, points: l.points.map(map) })),
    rects: plot.rects.map((r) => {
      const c = map({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
      // 90°로 돌렸으면 가로·세로를 바꾼다
      const [w, h] = turned ? [r.h, r.w] : [r.w, r.h];
      return { ...r, x: c.x - w / 2, y: c.y - h / 2, w, h };
    }),
  };
}

/* ───────────── 방향 표기 ───────────── */

export const SIDE_TEXT = {
  up: { ko: "업스테이지", en: "US" },
  down: { ko: "다운스테이지 / 객석", en: "DS" },
  /** 상수 = 객석에서 볼 때 오른쪽 = 무대에서 객석을 볼 때 왼쪽 = Stage Left */
  sangsu: { ko: "상수", en: "SL" },
  /** 하수 = 객석에서 볼 때 왼쪽 = Stage Right */
  hasu: { ko: "하수", en: "SR" },
} as const;

/** 배치도 네 변의 글자. 객석이 아래, 기본은 객석에서 볼 때 오른쪽이 상수. */
export function sideLabels(plot: Pick<StagePlot, "sideFlip" | "sideEn">): { top: string; bottom: string; left: string; right: string } {
  const t = (k: keyof typeof SIDE_TEXT) => (plot.sideEn ? `${SIDE_TEXT[k].ko} (${SIDE_TEXT[k].en})` : SIDE_TEXT[k].ko);
  return {
    top: t("up"),
    bottom: t("down"),
    right: plot.sideFlip ? t("hasu") : t("sangsu"),
    left: plot.sideFlip ? t("sangsu") : t("hasu"),
  };
}

/* ───────────── 공연장 (내 라이브러리) ───────────── */

/** 지금 배치도의 도면·돌리기·자르기와 스테이지박스 위치를 공연장으로 */
export function venueFromPlot(id: string, name: string, plot: StagePlot, show: Pick<Show, "stageBoxes">): Venue {
  const boxName = new Map(show.stageBoxes.map((b) => [b.id, b.name]));
  return {
    id,
    name: name.trim(),
    background: plot.background,
    boxes: plot.boxes.flatMap((b) => (boxName.has(b.stageBoxId) ? [{ name: boxName.get(b.stageBoxId)!, pos: b.pos, scale: b.scale, font: b.font }] : [])),
  };
}

/**
 * 공연장 고르기: 도면을 바꾸고(이미 놓은 것은 새 도면으로 옮김) 스테이지박스를 기본 위치에 놓는다.
 * 박스는 이름이 같은 것끼리, 남으면 순서대로 짝짓는다.
 */
export function applyVenue(plot: StagePlot | undefined, venue: Venue, show: Pick<Show, "stageBoxes">): StagePlot {
  const base = setBackground(plot ?? createStagePlot(venue.background), venue.background);
  const left = venue.boxes.slice();
  const pairs: { stageBoxId: string; v: Venue["boxes"][number] }[] = [];
  const rest: string[] = [];
  for (const b of show.stageBoxes) {
    const i = left.findIndex((v) => v.name.trim().toLowerCase() === b.name.trim().toLowerCase());
    if (i >= 0) pairs.push({ stageBoxId: b.id, v: left.splice(i, 1)[0] });
    else rest.push(b.id);
  }
  rest.forEach((id) => {
    const v = left.shift();
    if (v) pairs.push({ stageBoxId: id, v });
  });
  const placed = new Set(pairs.map((p) => p.stageBoxId));
  return {
    ...base,
    boxes: [...base.boxes.filter((b) => !placed.has(b.stageBoxId)), ...pairs.map(({ stageBoxId, v }) => ({ stageBoxId, pos: v.pos, scale: v.scale, font: v.font }))],
  };
}

/** data URL의 대략적인 바이트 수 (base64 → 원래 크기) */
export function dataUrlBytes(dataUrl: string): number {
  const i = dataUrl.indexOf(",");
  return Math.round(((dataUrl.length - i - 1) * 3) / 4);
}
