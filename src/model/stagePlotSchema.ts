/**
 * 배치도(스테이지 플롯) 데이터 모양 — Show 안의 `stagePlot`, 내 라이브러리의 `venues`, 크루 공유본의 `plot`.
 * schema.ts가 이 파일을 가져다 쓰므로 여기서는 schema.ts를 가져오지 않는다(순환 방지).
 *
 * 좌표: "배치 공간" = 도면을 객석이 아래로 오게 돌린 뒤의 바깥 사각형(픽셀 단위). 도면이 없으면 EMPTY_STAGE 크기.
 * 자르기는 이 공간 안의 비율(0~1)로 두어, 잘라내도 놓은 것의 위치가 도면에서 어긋나지 않는다.
 */
import { z } from "zod";

const Id = z.string().min(1);
const Num = z.number().finite();
const Ratio = z.number().min(0).max(1);

export const PlotPointSchema = z.object({ x: Num, y: Num });

/** 원본 도면에서 객석이 있는 쪽 — 이쪽이 아래로 오게 돌려 보여 준다 */
export const AUDIENCE_SIDES = ["bottom", "right", "top", "left"] as const;
export type AudienceSide = (typeof AUDIENCE_SIDES)[number];

export const PlotCropSchema = z.object({ x: Ratio, y: Ratio, w: Ratio.positive(), h: Ratio.positive() });

export const PlotBackgroundSchema = z.object({
  /** 줄여 저장한 도면 (data URL: webp/jpeg/png) */
  image: z.string().min(1),
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  fileName: z.string(),
  /** PDF에서 고른 쪽 (이미지면 null) */
  page: z.number().int().min(1).nullable(),
  audience: z.enum(AUDIENCE_SIDES),
  /** 미세 회전 (도) */
  fine: z.number().min(-45).max(45),
  crop: PlotCropSchema,
  /** 흐리게 (0 = 원본, 0.9 = 아주 옅게) */
  dim: z.number().min(0).max(0.9),
});

/** 자리(악기 위치): 채널 여러 개를 묶는다. pos가 null이면 아직 배치 안 됨. */
export const PlotSpotSchema = z.object({
  id: Id,
  name: z.string(),
  channelIds: z.array(Id),
  pos: PlotPointSchema.nullable(),
  /** 펼치기: 채널마다 작은 표지로 따로 놓기 */
  expanded: z.boolean(),
  /** 펼쳤을 때 채널 표지 위치 (없으면 자리 주변에 자동 배치) */
  chPos: z.record(z.string(), PlotPointSchema),
  /** 크기·글자 배율 (1 = 기본) */
  scale: Num.positive(),
  font: Num.positive(),
});

export const PlotBoxSchema = z.object({ stageBoxId: Id, pos: PlotPointSchema, scale: Num.positive(), font: Num.positive() });
export const PlotTextSchema = z.object({ id: Id, pos: PlotPointSchema, text: z.string(), font: Num.positive() });
export const PlotLineSchema = z.object({ id: Id, points: z.array(PlotPointSchema).min(2), dashed: z.boolean() });
export const PlotRectSchema = z.object({ id: Id, x: Num, y: Num, w: Num.positive(), h: Num.positive(), label: z.string(), font: Num.positive() });

export const NUMBER_MODES = ["channel", "port", "both"] as const;
export type NumberMode = (typeof NUMBER_MODES)[number];

export const StagePlotSchema = z.object({
  /** null = 도면 없이 빈 무대 */
  background: PlotBackgroundSchema.nullable(),
  spots: z.array(PlotSpotSchema),
  /** 도면 위에 놓은 스테이지박스 (없으면 배치 안 됨) */
  boxes: z.array(PlotBoxSchema),
  texts: z.array(PlotTextSchema),
  lines: z.array(PlotLineSchema),
  rects: z.array(PlotRectSchema),
  /** 마이크 인풋 번호: 채널 번호 / 스테이지박스 포트 / 둘 다 */
  numberMode: z.enum(NUMBER_MODES),
  /** true면 상수·하수를 반대로 (기본: 객석에서 볼 때 오른쪽이 상수) */
  sideFlip: z.boolean(),
  /** 영문 병기 (US/DS/SL/SR) */
  sideEn: z.boolean(),
});

/** 내 라이브러리의 공연장: 도면 + 돌리기·자르기 + 스테이지박스 기본 위치(박스 이름으로 짝지음) */
export const VenueSchema = z.object({
  id: Id,
  name: z.string().min(1),
  background: PlotBackgroundSchema.nullable(),
  boxes: z.array(z.object({ name: z.string(), pos: PlotPointSchema, scale: Num.positive(), font: Num.positive() })),
});

/* ───────────── 그리기용 (화면·인쇄·크루 공유가 같은 모양을 그린다) ───────────── */

const Rect = z.object({ x: Num, y: Num, w: Num, h: Num });
const Base = { key: z.string(), x: Num, y: Num, s: Num, f: Num };

export const PlotItemSchema = z.discriminatedUnion("kind", [
  /** 자리: 이름 + 번호 줄 */
  z.object({ kind: z.literal("spot"), ...Base, title: z.string(), lines: z.array(z.string()), color: z.string().nullable() }),
  /** 펼친 자리의 채널 표지 */
  z.object({ kind: z.literal("chan"), ...Base, num: z.string(), label: z.string(), color: z.string().nullable() }),
  /** 펼친 자리의 이름표 (끌면 표지 전체가 함께 움직인다) */
  z.object({ kind: z.literal("caption"), ...Base, text: z.string() }),
  z.object({ kind: z.literal("box"), ...Base, title: z.string(), lines: z.array(z.string()) }),
  z.object({ kind: z.literal("text"), ...Base, text: z.string() }),
  z.object({ kind: z.literal("line"), key: z.string(), points: z.array(Num), dashed: z.boolean(), s: Num }),
  z.object({ kind: z.literal("rect"), key: z.string(), x: Num, y: Num, w: Num, h: Num, f: Num, label: z.string() }),
]);

export const PlotViewSchema = z.object({
  /** 보여 줄 영역 (배치 공간 안의 자른 부분) */
  vb: Rect,
  /** 배치 공간 크기 */
  space: z.object({ w: Num, h: Num }),
  /** href: 화면·인쇄는 data URL, 크루 공유는 서버 주소 (공유본에는 빈 문자열 + 해시) */
  bg: z.object({ href: z.string(), w: Num, h: Num, rotation: Num, dim: Num }).nullable(),
  /** 도면이 없으면 빈 무대 사각형 */
  stage: Rect.nullable(),
  /** 글자·표지 기본 크기 (배치 공간 단위) */
  unit: Num,
  sides: z.object({ top: z.string(), bottom: z.string(), left: z.string(), right: z.string() }),
  items: z.array(PlotItemSchema),
  /** 범례: 배치한 자리별 채널 */
  legend: z.array(z.object({ name: z.string(), ch: z.string(), ports: z.string(), sources: z.string() })),
});

export type PlotPoint = z.infer<typeof PlotPointSchema>;
export type PlotCrop = z.infer<typeof PlotCropSchema>;
export type PlotBackground = z.infer<typeof PlotBackgroundSchema>;
export type PlotSpot = z.infer<typeof PlotSpotSchema>;
export type PlotBox = z.infer<typeof PlotBoxSchema>;
export type PlotText = z.infer<typeof PlotTextSchema>;
export type PlotLine = z.infer<typeof PlotLineSchema>;
export type PlotRect = z.infer<typeof PlotRectSchema>;
export type StagePlot = z.infer<typeof StagePlotSchema>;
export type Venue = z.infer<typeof VenueSchema>;
export type PlotItem = z.infer<typeof PlotItemSchema>;
export type PlotView = z.infer<typeof PlotViewSchema>;
