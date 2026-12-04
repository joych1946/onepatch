/** 배치도: 도면 돌리기·자르기, 방향 표기, 공연장 */
import { describe, expect, it } from "vitest";
import { createSampleShow } from "@/sample/fivePieceBand";
import { parseShow } from "@/model/serialize";
import { LibrarySchema } from "@/model/library";
import { createDefaultLibrary } from "@/model/libraryDefaults";
import type { PlotBackground } from "@/model/stagePlotSchema";
import { applyVenue, createStagePlot, plotSpace, rotatedSize, setBackground, sideLabels, turnAudience, venueFromPlot, viewRect } from "@/model/stagePlot";
import { buildPlotView } from "@/model/plotView";

const bg = (patch: Partial<PlotBackground> = {}): PlotBackground => ({
  image: "data:image/png;base64,AAAA",
  width: 2000,
  height: 1000,
  fileName: "hall.png",
  page: null,
  audience: "bottom",
  fine: 0,
  crop: { x: 0, y: 0, w: 1, h: 1 },
  dim: 0.3,
  ...patch,
});

describe("예전 저장본", () => {
  it("배치도 없는 Show와 공연장 없는 내 라이브러리가 그대로 열린다", () => {
    const s = createSampleShow();
    expect(s.stagePlot).toBeUndefined();
    const r = parseShow(JSON.parse(JSON.stringify(s)));
    expect(r.ok).toBe(true);
    const lib = JSON.parse(JSON.stringify(createDefaultLibrary()));
    delete lib.venues;
    expect(LibrarySchema.parse(lib).venues).toEqual([]);
  });

  it("배치도가 있는 Show도 JSON 왕복", () => {
    const s = { ...createSampleShow(), stagePlot: createStagePlot(bg()) };
    const r = parseShow(JSON.parse(JSON.stringify(s)));
    if (!r.ok) throw new Error(r.errors.join("\n"));
    expect(r.show.stagePlot).toEqual(s.stagePlot);
  });
});

describe("방향", () => {
  it("객석이 원본의 오른쪽이면 시계 방향 90°: 배치 공간은 가로·세로가 바뀐다", () => {
    expect(plotSpace(bg())).toEqual({ w: 2000, h: 1000 });
    expect(plotSpace(bg({ audience: "right" }))).toEqual({ w: 1000, h: 2000 });
    expect(plotSpace(bg({ audience: "top" }))).toEqual({ w: 2000, h: 1000 });
    expect(rotatedSize(100, 100, 45).w).toBeCloseTo(141.421, 2);
  });

  it("90° 돌리기 순서: 아래 → 오른쪽 → 위 → 왼쪽", () => {
    expect(turnAudience("bottom", 1)).toBe("right");
    expect(turnAudience("left", 1)).toBe("bottom");
    expect(turnAudience("bottom", -1)).toBe("left");
  });

  it("자르기는 배치 공간 비율", () => {
    expect(viewRect(bg({ crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } }))).toEqual({ x: 200, y: 200, w: 1000, h: 500 });
  });

  it("같은 도면을 90° 돌리면 놓은 것도 함께 돈다 (가운데 기준)", () => {
    const p = { ...createStagePlot(bg()), texts: [{ id: "t", pos: { x: 2000, y: 500 }, text: "오른쪽 끝", font: 1 }] };
    const turned = setBackground(p, bg({ audience: "right" }));
    // 오른쪽 끝 가운데 → 시계 방향 90° → 아래 끝 가운데
    expect(turned.texts[0].pos.x).toBeCloseTo(500);
    expect(turned.texts[0].pos.y).toBeCloseTo(2000);
  });

  it("빈 무대에서 도면으로 바꾸면 비율로 옮긴다", () => {
    const p = { ...createStagePlot(null), texts: [{ id: "t", pos: { x: 800, y: 500 }, text: "가운데", font: 1 }] };
    expect(setBackground(p, bg()).texts[0].pos).toEqual({ x: 1000, y: 500 });
  });
});

describe("방향 표기: 객석에서 볼 때 오른쪽이 상수(SL), 왼쪽이 하수(SR)", () => {
  it("기본", () => {
    expect(sideLabels({ sideFlip: false, sideEn: true })).toEqual({ top: "업스테이지 (US)", bottom: "다운스테이지 / 객석 (DS)", right: "상수 (SL)", left: "하수 (SR)" });
  });
  it("반대로 + 영문 끄기", () => {
    expect(sideLabels({ sideFlip: true, sideEn: false })).toEqual({ top: "업스테이지", bottom: "다운스테이지 / 객석", right: "하수", left: "상수" });
  });
  it("그릴 내용에 들어간다", () => {
    const s = createSampleShow();
    const v = buildPlotView(s, createStagePlot(null));
    expect(v.sides.right).toBe("상수 (SL)");
    expect(v.stage).not.toBeNull();
    expect(v.bg).toBeNull();
  });
});

describe("공연장", () => {
  it("저장한 공연장을 새 Show에서 고르면 도면과 스테이지박스 기본 위치가 들어온다 (박스 이름으로 짝짓기)", () => {
    const a = createSampleShow();
    const plotA = { ...createStagePlot(bg({ audience: "left", crop: { x: 0.1, y: 0, w: 0.8, h: 1 } })), boxes: [{ stageBoxId: a.stageBoxes[1].id, pos: { x: 100, y: 200 }, scale: 1, font: 1.2 }] };
    const venue = venueFromPlot("v1", "OO아트홀", plotA, a);
    expect(venue.boxes).toEqual([{ name: "Rio1608", pos: { x: 100, y: 200 }, scale: 1, font: 1.2 }]);

    const b = createSampleShow();
    const plotB = applyVenue(undefined, venue, b);
    expect(plotB.background).toEqual(plotA.background);
    expect(plotB.boxes).toEqual([{ stageBoxId: b.stageBoxes[1].id, pos: { x: 100, y: 200 }, scale: 1, font: 1.2 }]);
  });

  it("이름이 맞는 박스가 없으면 순서대로", () => {
    const a = createSampleShow();
    const venue = { id: "v", name: "홀", background: null, boxes: [{ name: "Tio1608", pos: { x: 1, y: 2 }, scale: 1, font: 1 }] };
    expect(applyVenue(undefined, venue, a).boxes.map((b) => b.stageBoxId)).toEqual([a.stageBoxes[0].id]);
  });
});
