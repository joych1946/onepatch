/** 배치도: 자리 초안, 번호 표시, 인풋리스트 연동, 편집 */
import { describe, expect, it } from "vitest";
import { createSampleShow } from "@/sample/fivePieceBand";
import { createDefaultLibrary } from "@/model/libraryDefaults";
import { findSource } from "@/model/library";
import { createStagePlot } from "@/model/stagePlot";
import { buildPlotView } from "@/model/plotView";
import { chanPos, draftSpots, formatNumberList, looseChannels, mergeSpots, moveChannel, moveItems, placeBox, placeSpot, pruneStale, removeItems, setExpanded, splitSpot, alignItems } from "@/model/plotSpots";
import type { Show } from "@/model/schema";

const lib = createDefaultLibrary();
const groupOf = (src: string) => {
  const f = findSource(lib, src);
  return f ? (lib.groups.find((g) => g.id === f.src.groupId)?.name ?? null) : null;
};
const draft = (s: Show) => draftSpots(s, createStagePlot(null), groupOf);
const spotItems = (s: Show) => buildPlotView(s, s.stagePlot!).items.filter((i) => i.kind === "spot") as Extract<ReturnType<typeof buildPlotView>["items"][number], { kind: "spot" }>[];

describe("번호 표시", () => {
  it("이어지면 범위, 떨어지면 나열", () => {
    expect(formatNumberList([3, 1, 2, 4, 7, 9, 10])).toBe("1–4, 7, 9–10");
    expect(formatNumberList([5])).toBe("5");
  });
});

describe("자리 초안 (샘플 Show)", () => {
  const s = createSampleShow();
  const plot = draft(s);
  it("연주자/파트로 묶고, 처음에는 배치 안 됨", () => {
    expect(plot.spots.map((x) => x.name)).toEqual(["드럼", "Bass", "Gt./Vo.", "건반", "Vocal", "MC", "FOH"]);
    expect(plot.spots.every((x) => x.pos === null)).toBe(true);
    expect(looseChannels(s, plot)).toEqual([]);
  });
  it("드럼 자리에 Ch 범위가 표시된다", () => {
    const drum = plot.spots[0];
    const shown = { ...s, stagePlot: placeSpot(plot, drum.id, { x: 800, y: 300 }) };
    expect(spotItems(shown)[0]).toMatchObject({ title: "드럼", lines: ["Ch 1–10"] });
    // 떨어진 번호는 나열
    const gt = shown.stagePlot.spots.find((x) => x.name === "Gt./Vo.")!;
    const s2 = { ...shown, stagePlot: placeSpot(shown.stagePlot, gt.id, { x: 100, y: 100 }) };
    expect(spotItems(s2).find((i) => i.title === "Gt./Vo.")!.lines).toEqual(["Ch 13–16, 22"]);
    expect(buildPlotView(s2, s2.stagePlot).legend.map((l) => l.name)).toEqual(["드럼", "Gt./Vo."]);
  });
  it("표시 방식: 스테이지박스 포트 / 둘 다", () => {
    const p = placeSpot(plot, plot.spots[0].id, { x: 1, y: 1 });
    expect(spotItems({ ...s, stagePlot: { ...p, numberMode: "port" } })[0].lines).toEqual(["Rio3224 1–10"]);
    expect(spotItems({ ...s, stagePlot: { ...p, numberMode: "both" } })[0].lines).toEqual(["Ch 1–10", "Rio3224 1–10"]);
  });
});

describe("인풋리스트 연동", () => {
  const base = createSampleShow();
  const p0 = draft(base);
  const plot = placeSpot(p0, p0.spots[0].id, { x: 1, y: 1 });
  it("채널 번호를 바꾸면 배치도 번호가 따라 바뀐다", () => {
    const s = { ...base, stagePlot: plot, inputs: base.inputs.map((c) => ({ ...c, number: c.number + 20 })) };
    expect(spotItems(s)[0].lines).toEqual(["Ch 21–30"]);
  });
  it("채널을 지우면 자리에서 빠지고, 새 채널은 배치 안 된 목록에 나타난다", () => {
    const s: Show = { ...base, stagePlot: plot, inputs: [...base.inputs.filter((c) => c.number !== 3), { ...base.inputs[0], id: "new", number: 27, source: "Perc", performer: "" }] };
    expect(spotItems(s)[0].lines).toEqual(["Ch 1–2, 4–10"]);
    expect(looseChannels(s, s.stagePlot!).map((c) => c.id)).toEqual(["new"]);
    expect(pruneStale(s.stagePlot!, s).spots[0].channelIds).not.toContain("ch-3");
    // 자리로 묶기: 악기군(퍼커션)으로
    expect(draftSpots(s, s.stagePlot!, groupOf).spots.at(-1)).toMatchObject({ name: "퍼커션", channelIds: ["new"], pos: null });
  });
});

describe("편집", () => {
  const s = createSampleShow();
  const plot = draft(s);
  const [drum, bass] = plot.spots;
  it("합치기·나누기·채널 옮기기", () => {
    const merged = mergeSpots(plot, [drum.id, bass.id]);
    expect(merged.spots.length).toBe(plot.spots.length - 1);
    expect(merged.spots[0].channelIds.length).toBe(drum.channelIds.length + bass.channelIds.length);
    const { plot: split, spotId } = splitSpot(plot, drum.id, ["ch-9", "ch-10"], "OH");
    expect(split.spots.find((x) => x.id === spotId)!.channelIds).toEqual(["ch-9", "ch-10"]);
    expect(split.spots[0].channelIds).not.toContain("ch-9");
    const moved = moveChannel(plot, "ch-1", bass.id);
    expect(moved.spots[1].channelIds).toContain("ch-1");
    expect(moved.spots[0].channelIds).not.toContain("ch-1");
  });
  it("펼치면 채널마다 표지, 하나씩 옮길 수 있다", () => {
    const p = setExpanded(placeSpot(plot, drum.id, { x: 500, y: 500 }), drum.id, true);
    const v = buildPlotView(s, p);
    const chans = v.items.filter((i) => i.kind === "chan");
    expect(chans.length).toBe(10);
    expect(chans[0]).toMatchObject({ num: "1", label: "Kick In" });
    const pos = (x: typeof p, id: string) => chanPos(x, x.spots[0], id, Number(id.slice(3)) - 1);
    const p2 = moveItems(p, [`ch:${drum.id}:ch-1`], 10, 0, s);
    expect(pos(p2, "ch-1")).toEqual({ x: pos(p, "ch-1").x + 10, y: pos(p, "ch-1").y });
    expect(pos(p2, "ch-2")).toEqual(pos(p, "ch-2"));
    // 자리(이름표)를 옮기면 옮긴 표지·안 옮긴 표지 모두 함께
    const p3 = moveItems(p2, [`spot:${drum.id}`], 0, 5, s);
    expect(pos(p3, "ch-1").y).toBe(pos(p2, "ch-1").y + 5);
    expect(pos(p3, "ch-2").y).toBe(pos(p2, "ch-2").y + 5);
  });
  it("Delete: 자리·박스는 배치 해제, 펼친 채널은 자리에서 빼기", () => {
    let p = placeBox(placeSpot(plot, drum.id, { x: 1, y: 1 }), s.stageBoxes[0].id, { x: 2, y: 2 });
    p = removeItems(p, [`spot:${drum.id}`, `box:${s.stageBoxes[0].id}`]);
    expect(p.spots[0].pos).toBeNull();
    expect(p.boxes).toEqual([]);
    const e = setExpanded(placeSpot(plot, drum.id, { x: 1, y: 1 }), drum.id, true);
    expect(removeItems(e, [`ch:${drum.id}:ch-1`]).spots[0].channelIds).not.toContain("ch-1");
  });
  it("정렬: 가로 한 줄로", () => {
    let p = placeSpot(plot, drum.id, { x: 0, y: 0 });
    p = placeSpot(p, bass.id, { x: 100, y: 40 });
    const a = alignItems(p, [`spot:${drum.id}`, `spot:${bass.id}`], "row", s);
    expect(a.spots[0].pos!.y).toBe(20);
    expect(a.spots[1].pos!.y).toBe(20);
  });
  it("정렬: 가로로 늘어선 것을 세로 한 줄로 → 한 점에 겹치지 않고 왼쪽부터 위→아래로 쌓임", () => {
    const ids = [drum.id, bass.id, plot.spots[2].id];
    let p = plot;
    ids.forEach((id, i) => (p = placeSpot(p, id, { x: 100 + i * 200, y: 300 })));
    const keys = ids.map((id) => `spot:${id}`);
    const size = () => ({ w: 80, h: 40 });
    const c = alignItems(p, keys, "column", s, size);
    const pos = ids.map((id) => c.spots.find((x) => x.id === id)!.pos!);
    expect(new Set(pos.map((q) => q.x)).size).toBe(1);
    expect(pos[0].y).toBeLessThan(pos[1].y);
    expect(pos[1].y).toBeLessThan(pos[2].y);
    expect(pos[1].y - pos[0].y).toBeGreaterThanOrEqual(40);
    // 세로 간격 같게도 같은 경우에 벌어진다
    const v = alignItems(p, keys, "spreadY", s, size);
    const vy = ids.map((id) => v.spots.find((x) => x.id === id)!.pos!.y);
    expect(vy[1] - vy[0]).toBeCloseTo(vy[2] - vy[1]);
    expect(vy[1] - vy[0]).toBeGreaterThanOrEqual(40);
  });
  it("정렬: 가로 간격 같게 — 상자 사이 빈칸이 같고 양 끝은 그대로", () => {
    const ids = [drum.id, bass.id, plot.spots[2].id];
    let p = plot;
    [0, 120, 1000].forEach((x, i) => (p = placeSpot(p, ids[i], { x, y: i * 30 })));
    const w = [100, 200, 100];
    const a = alignItems(p, ids.map((id) => `spot:${id}`), "spreadX", s, (k) => ({ w: w[ids.indexOf(k.slice(5))], h: 40 }));
    const x = ids.map((id) => a.spots.find((q) => q.id === id)!.pos!.x);
    expect(x[0]).toBe(0);
    expect(x[2]).toBe(1000);
    const gap1 = x[1] - 100 - (x[0] + 50);
    const gap2 = x[2] - 50 - (x[1] + 100);
    expect(gap1).toBeCloseTo(gap2);
    expect(a.spots.find((q) => q.id === ids[1])!.pos!.y).toBe(30);
  });
  it("스테이지박스: 이름과 쓰는 포트 범위", () => {
    const p = placeBox(plot, s.stageBoxes[0].id, { x: 3, y: 3 });
    const box = buildPlotView(s, p).items.find((i) => i.kind === "box");
    expect(box).toMatchObject({ title: "Rio3224", lines: ["IN 1–20", "OUT 1–3, 5–13, 15–16"] });
  });
});
