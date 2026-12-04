"use client";

/**
 * 배치도 그리기 (SVG) — 편집 화면, 인쇄, 크루 화면이 같은 것을 쓴다.
 * 그릴 내용(PlotView)은 미리 사람이 읽는 글자로 만들어 받는다. 크루 화면이 가볍도록 모델 코드는 가져오지 않는다(타입만).
 * 흑백 인쇄에서도 번호가 읽히게: 번호는 흰 바탕 위에 검은 글자, 도면 위 글자는 흰 테두리.
 */
import type { PointerEvent as RPointerEvent, ReactNode, Ref } from "react";
import type { PlotItem, PlotView } from "@/model/stagePlotSchema";

/* ───────────── 크기 계산 (선택·끌기의 범위 계산에도 씀) ───────────── */

/** 글자 폭 어림 (한글 1em, 영문 대문자·숫자 0.62em, 소문자 0.55em) */
export function textWidth(s: string, size: number): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    w += c >= 0x1100 ? 1 : ch === " " ? 0.3 : /[A-Z0-9–]/.test(ch) ? 0.62 : /[a-z]/.test(ch) ? 0.53 : 0.6;
  }
  return w * size;
}

export type Box = { x: number; y: number; w: number; h: number };

/** 판 둘레 여백 (방향 글자 자리) */
export const frameMargin = (unit: number) => unit * 3.4;

type SpotItem = Extract<PlotItem, { kind: "spot" }>;
type ChanItem = Extract<PlotItem, { kind: "chan" }>;
type BoxItem = Extract<PlotItem, { kind: "box" }>;

function spotLayout(it: SpotItem | BoxItem, u: number) {
  const fs = u * it.f;
  const ls = fs * 0.86;
  const pad = u * 0.55 * it.s;
  const w = Math.max(u * 4.5 * it.s, textWidth(it.title, fs) + pad * 2, ...it.lines.map((l) => textWidth(l, ls) + pad * 2));
  const h = pad * 2 + fs * 1.15 + it.lines.length * ls * 1.2;
  return { fs, ls, pad, w, h };
}
function chanLayout(it: ChanItem, u: number) {
  const fs = u * 0.95 * it.f;
  const w = Math.max(u * 2.1 * it.s, textWidth(it.num, fs) + u * 0.7);
  const h = Math.max(u * 1.7 * it.s, fs * 1.5);
  return { fs, w, h, ls: fs * 0.75 };
}

/** 항목이 차지하는 사각형 (선택 표시·범위 선택) */
export function itemBounds(it: PlotItem, u: number): Box {
  switch (it.kind) {
    case "spot":
    case "box": {
      const { w, h } = spotLayout(it, u);
      return { x: it.x - w / 2, y: it.y - h / 2, w, h };
    }
    case "chan": {
      const { w, h, ls } = chanLayout(it, u);
      const lw = it.label ? textWidth(it.label, ls) : 0;
      const ww = Math.max(w, lw);
      return { x: it.x - ww / 2, y: it.y - h / 2, w: ww, h: h + (it.label ? ls * 1.3 : 0) };
    }
    case "caption":
    case "text": {
      const fs = u * (it.kind === "caption" ? 1 : 0.9) * it.f;
      const lines = it.text.split("\n");
      const w = Math.max(u, ...lines.map((l) => textWidth(l, fs)));
      return { x: it.x - w / 2, y: it.y - fs * 0.6, w, h: fs * 1.25 * lines.length };
    }
    case "line": {
      const xs = it.points.filter((_, i) => i % 2 === 0);
      const ys = it.points.filter((_, i) => i % 2 === 1);
      const pad = u * 0.4;
      return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
    }
    case "rect":
      return { x: it.x, y: it.y, w: it.w, h: it.h };
  }
}

/* ───────────── 그리기 ───────────── */

const HALO = { paintOrder: "stroke" as const, stroke: "#fff", strokeLinejoin: "round" as const };

function Item({ it, u, selected }: { it: PlotItem; u: number; selected: boolean }) {
  const sel = selected ? <SelBox b={itemBounds(it, u)} u={u} /> : null;
  switch (it.kind) {
    case "spot":
    case "box": {
      const { fs, ls, pad, w, h } = spotLayout(it, u);
      const x = it.x - w / 2;
      const y = it.y - h / 2;
      const isBox = it.kind === "box";
      const color = it.kind === "spot" ? (it.color ?? "#000") : "#000";
      return (
        <g>
          <rect x={x} y={y} width={w} height={h} rx={isBox ? u * 0.15 : u * 0.5} fill={isBox ? "#eef2f7" : "#fff"} stroke={color} strokeWidth={u * (isBox ? 0.14 : 0.2)} />
          {it.kind === "spot" && it.color && <rect x={x} y={y} width={u * 0.45} height={h} rx={u * 0.2} fill={it.color} />}
          <text x={it.x} y={y + pad + fs * 0.9} fontSize={fs} fontWeight={700} textAnchor="middle" fill="#000">
            {isBox ? "▣ " : ""}
            {it.title}
          </text>
          {it.lines.map((l, i) => (
            <text key={i} x={it.x} y={y + pad + fs * 1.15 + ls * (i + 0.95) * 1.2} fontSize={ls} fontWeight={600} textAnchor="middle" fill="#000">
              {l}
            </text>
          ))}
          {sel}
        </g>
      );
    }
    case "chan": {
      const { fs, w, h, ls } = chanLayout(it, u);
      return (
        <g>
          <rect x={it.x - w / 2} y={it.y - h / 2} width={w} height={h} rx={h / 2} fill="#fff" stroke={it.color ?? "#000"} strokeWidth={u * 0.18} />
          <text x={it.x} y={it.y + fs * 0.35} fontSize={fs} fontWeight={700} textAnchor="middle" fill="#000">
            {it.num}
          </text>
          {it.label && (
            <text x={it.x} y={it.y + h / 2 + ls * 1.05} fontSize={ls} textAnchor="middle" fill="#000" strokeWidth={ls * 0.3} {...HALO}>
              {it.label}
            </text>
          )}
          {sel}
        </g>
      );
    }
    case "caption":
    case "text": {
      const fs = u * (it.kind === "caption" ? 1 : 0.9) * it.f;
      return (
        <g>
          {it.text.split("\n").map((l, i) => (
            <text key={i} x={it.x} y={it.y + fs * 0.35 + i * fs * 1.25} fontSize={fs} fontWeight={it.kind === "caption" ? 700 : 500} textAnchor="middle" fill="#000" strokeWidth={fs * 0.3} {...HALO}>
              {l}
            </text>
          ))}
          {sel}
        </g>
      );
    }
    case "line": {
      const pts = it.points.join(" ");
      return (
        <g>
          {/* 누르기 쉽게 투명한 굵은 선 */}
          <polyline points={pts} fill="none" stroke="transparent" strokeWidth={u * 1.2} />
          <polyline points={pts} fill="none" stroke="#000" strokeWidth={u * 0.18 * it.s} strokeDasharray={it.dashed ? `${u * 0.8} ${u * 0.5}` : undefined} strokeLinecap="round" strokeLinejoin="round" />
          {sel}
        </g>
      );
    }
    case "rect": {
      const fs = u * 0.85 * it.f;
      return (
        <g>
          <rect x={it.x} y={it.y} width={it.w} height={it.h} fill="rgb(0 0 0 / 0.05)" stroke="#444" strokeWidth={u * 0.12} />
          {it.label && (
            <text x={it.x + u * 0.4} y={it.y + fs * 1.1} fontSize={fs} fontWeight={600} fill="#000" strokeWidth={fs * 0.3} {...HALO}>
              {it.label}
            </text>
          )}
          {sel}
        </g>
      );
    }
  }
}

function SelBox({ b, u }: { b: Box; u: number }) {
  const p = u * 0.3;
  return <rect x={b.x - p} y={b.y - p} width={b.w + p * 2} height={b.h + p * 2} fill="none" stroke="#2563eb" strokeWidth={u * 0.15} strokeDasharray={`${u * 0.5} ${u * 0.3}`} pointerEvents="none" className="no-print" />;
}

export default function PlotSvg({
  view,
  viewBox,
  selected,
  onItemPointerDown,
  onBackgroundPointerDown,
  onPointerMove,
  onPointerUp,
  svgRef,
  className,
  style,
  children,
  hideItems,
}: {
  view: PlotView;
  /** 확대·이동 중인 보기 (없으면 전체) */
  viewBox?: Box;
  selected?: ReadonlySet<string>;
  onItemPointerDown?: (key: string, e: RPointerEvent<SVGGElement>) => void;
  onBackgroundPointerDown?: (e: RPointerEvent<SVGElement>) => void;
  /** 끌기 중 (setPointerCapture로 svg가 받는다) */
  onPointerMove?: (e: RPointerEvent<SVGElement>) => void;
  onPointerUp?: (e: RPointerEvent<SVGElement>) => void;
  svgRef?: Ref<SVGSVGElement>;
  className?: string;
  style?: React.CSSProperties;
  /** 그 위에 덧그릴 것 (범위 선택 상자 등, 배치 공간 좌표) */
  children?: ReactNode;
  /** 그리지 않을 항목 (끄는 중인 미리보기 등) */
  hideItems?: ReadonlySet<string>;
}) {
  const { vb, unit: u } = view;
  const m = frameMargin(u);
  const outer = { x: vb.x - m, y: vb.y - m, w: vb.w + m * 2, h: vb.h + m * 2 };
  const v = viewBox ?? outer;
  const sideFs = u * 1.25;
  const clipId = `plotclip-${Math.round(vb.x)}-${Math.round(vb.y)}-${Math.round(vb.w)}`;
  return (
    <svg
      ref={svgRef}
      viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`}
      className={className}
      style={style}
      preserveAspectRatio="xMidYMid meet"
      fontFamily="var(--font-sans), sans-serif"
      onPointerDown={onBackgroundPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} />
        </clipPath>
      </defs>
      <rect x={outer.x} y={outer.y} width={outer.w} height={outer.h} fill="#fff" data-bg="1" />
      <g clipPath={`url(#${clipId})`} data-bg="1">
        {view.bg && view.bg.href && (
          <g transform={`translate(${view.space.w / 2} ${view.space.h / 2}) rotate(${view.bg.rotation}) translate(${-view.bg.w / 2} ${-view.bg.h / 2})`}>
            <image href={view.bg.href} width={view.bg.w} height={view.bg.h} preserveAspectRatio="none" />
          </g>
        )}
        {view.bg && view.bg.dim > 0 && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="#fff" opacity={view.bg.dim} />}
        {view.stage && <rect x={view.stage.x} y={view.stage.y} width={view.stage.w} height={view.stage.h} fill="#fafafa" stroke="#555" strokeWidth={u * 0.2} />}
      </g>
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="none" stroke="#000" strokeWidth={u * 0.12} pointerEvents="none" />
      {/* 방향 표기 */}
      <g fontSize={sideFs} fontWeight={700} fill="#000" textAnchor="middle" pointerEvents="none">
        <text x={vb.x + vb.w / 2} y={vb.y - m / 2 + sideFs * 0.35}>▲ {view.sides.top}</text>
        <text x={vb.x + vb.w / 2} y={vb.y + vb.h + m / 2 + sideFs * 0.35}>▼ {view.sides.bottom}</text>
        <text transform={`translate(${vb.x - m / 2 + sideFs * 0.35} ${vb.y + vb.h / 2}) rotate(-90)`}>{view.sides.left}</text>
        <text transform={`translate(${vb.x + vb.w + m / 2 - sideFs * 0.35} ${vb.y + vb.h / 2}) rotate(90)`}>{view.sides.right}</text>
      </g>
      {view.items.map((it) =>
        hideItems?.has(it.key) ? null : (
          <g
            key={it.key}
            data-key={it.key}
            style={onItemPointerDown ? { cursor: "move" } : undefined}
            onPointerDown={onItemPointerDown ? (e) => {
              e.stopPropagation();
              onItemPointerDown(it.key, e);
            } : undefined}
          >
            <Item it={it} u={u} selected={!!selected?.has(it.key)} />
          </g>
        ),
      )}
      {children}
    </svg>
  );
}
