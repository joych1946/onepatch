/**
 * 배치도 그릴 내용 만들기 — 순수 함수. Show + 배치도 → PlotView (사람이 읽는 글자와 좌표).
 * 화면·인쇄·크루 공유가 같은 결과를 그린다. 인풋리스트를 고치면 여기서 다시 계산되므로 표시가 바로 바뀐다.
 */
import type { Show } from "./schema";
import type { PlotView, StagePlot } from "./stagePlotSchema";
import { plotSpace, rotationOf, sideLabels, viewRect } from "./stagePlot";

/** 글자·표지 기본 크기: 보이는 영역 긴 변의 1/70 */
export const plotUnit = (vb: { w: number; h: number }) => Math.max(vb.w, vb.h) / 70;

export function buildPlotView(show: Show, plot: StagePlot, opts: { href?: string } = {}): PlotView {
  void show;
  const bg = plot.background;
  const space = plotSpace(bg);
  const vb = viewRect(bg);
  return {
    vb,
    space,
    bg: bg ? { href: opts.href ?? bg.image, w: bg.width, h: bg.height, rotation: rotationOf(bg), dim: bg.dim } : null,
    stage: bg ? null : { x: space.w * 0.06, y: space.h * 0.08, w: space.w * 0.88, h: space.h * 0.8 },
    unit: plotUnit(vb),
    sides: sideLabels(plot),
    items: [],
    legend: [],
  };
}
