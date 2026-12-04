/**
 * 배치도 그릴 내용 만들기 — 순수 함수. Show + 배치도 → PlotView (사람이 읽는 글자와 좌표).
 * 화면·인쇄·크루 공유가 같은 결과를 그린다. 인풋리스트를 고치면 여기서 다시 계산되므로 표시가 바로 바뀐다.
 */
import { COLOR_SWATCH } from "./labels";
import type { Color, InputChannel, Show } from "./schema";
import type { PlotItem, PlotView, StagePlot } from "./stagePlotSchema";
import { plotSpace, plotUnit, rotationOf, sideLabels, viewRect } from "./stagePlot";
import { chanPos, formatNumberList, portRanges, portText, spotChannels, spotNumberLines } from "./plotSpots";

export { plotUnit };

/** 채널들의 대표 색 (가장 많은 것, 흰색·없음은 빼고) */
function mainColor(chans: InputChannel[]): string | null {
  const count = new Map<Color, number>();
  for (const c of chans) if (c.color !== "none" && c.color !== "white") count.set(c.color, (count.get(c.color) ?? 0) + 1);
  const best = [...count].sort((a, b) => b[1] - a[1])[0];
  return best ? COLOR_SWATCH[best[0]] : null;
}

/** 펼친 채널 표지의 번호와 이름 */
function chanText(show: Show, c: InputChannel, mode: StagePlot["numberMode"]): { num: string; label: string } {
  const name = c.shortName.trim() || c.source.trim();
  if (mode === "channel") return { num: String(c.number), label: name };
  if (mode === "port") return { num: portText(show, c), label: name };
  return { num: String(c.number), label: `${name} · ${portText(show, c)}` };
}

export function buildPlotView(show: Show, plot: StagePlot, opts: { href?: string } = {}): PlotView {
  const bg = plot.background;
  const space = plotSpace(bg);
  const vb = viewRect(bg);
  const items: PlotItem[] = [];

  for (const r of plot.rects) items.push({ kind: "rect", key: `rect:${r.id}`, x: r.x, y: r.y, w: r.w, h: r.h, f: r.font, label: r.label });
  for (const l of plot.lines) items.push({ kind: "line", key: `line:${l.id}`, points: l.points.flatMap((p) => [p.x, p.y]), dashed: l.dashed, s: 1 });

  for (const b of plot.boxes) {
    const box = show.stageBoxes.find((x) => x.id === b.stageBoxId);
    if (!box) continue;
    const ins = show.inputs.flatMap((c) => (c.port?.kind === "stagebox" && c.port.stageBoxId === box.id ? [c.port.port] : []));
    const outs = show.outputs.flatMap((o) => o.ports.flatMap((p) => (p.kind === "stagebox" && p.stageBoxId === box.id ? [p.port] : [])));
    items.push({
      kind: "box",
      key: `box:${box.id}`,
      x: b.pos.x,
      y: b.pos.y,
      s: b.scale,
      f: b.font,
      title: box.name,
      lines: [`IN ${ins.length ? formatNumberList(ins) : "—"}`, ...(box.outputs ? [`OUT ${outs.length ? formatNumberList(outs) : "—"}`] : [])],
    });
  }

  const legend: PlotView["legend"] = [];
  const placed = plot.spots
    .map((s) => ({ s, chans: spotChannels(show, s) }))
    .filter((x) => x.s.pos)
    .sort((a, b) => (a.chans[0]?.number ?? 1e9) - (b.chans[0]?.number ?? 1e9));
  for (const { s, chans } of placed) {
    const pos = s.pos!;
    const color = mainColor(chans);
    if (s.expanded) {
      items.push({ kind: "caption", key: `spot:${s.id}`, x: pos.x, y: pos.y, s: s.scale, f: s.font, text: s.name || "자리" });
      chans.forEach((c, i) => {
        const p = chanPos(plot, s, c.id, i);
        items.push({ kind: "chan", key: `ch:${s.id}:${c.id}`, x: p.x, y: p.y, s: s.scale, f: s.font, ...chanText(show, c, plot.numberMode), color: c.color !== "none" && c.color !== "white" ? COLOR_SWATCH[c.color] : null });
      });
    } else {
      items.push({ kind: "spot", key: `spot:${s.id}`, x: pos.x, y: pos.y, s: s.scale, f: s.font, title: s.name || "자리", lines: spotNumberLines(show, chans, plot.numberMode), color });
    }
    legend.push({
      name: s.name || "자리",
      ch: chans.length ? formatNumberList(chans.map((c) => c.number)) : "—",
      ports: portRanges(show, chans).join(", ") || "—",
      sources: chans.map((c) => c.shortName.trim() || c.source.trim()).join(", "),
    });
  }

  for (const t of plot.texts) items.push({ kind: "text", key: `text:${t.id}`, x: t.pos.x, y: t.pos.y, s: 1, f: t.font, text: t.text });

  return {
    vb,
    space,
    bg: bg ? { href: opts.href ?? bg.image, w: bg.width, h: bg.height, rotation: rotationOf(bg), dim: bg.dim } : null,
    stage: bg ? null : { x: space.w * 0.06, y: space.h * 0.08, w: space.w * 0.88, h: space.h * 0.8 },
    unit: plotUnit(vb),
    sides: sideLabels(plot),
    items,
    legend,
  };
}
