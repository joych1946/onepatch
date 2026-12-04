"use client";

/**
 * 배치도 확대·축소와 이동: 휠(커서 기준 확대), 트랙패드 두 손가락(이동·핀치), 터치 두 손가락(핀치·이동).
 * 보기는 SVG viewBox로 바꾼다 (배치 공간 좌표 그대로라 끌기 계산이 단순하다).
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Box } from "./PlotSvg";

const clampZoom = (full: Box, v: Box): Box => {
  // 너무 멀리(전체의 1.5배)·너무 가까이(전체의 1/12) 가지 않게
  const k = Math.min(1.5, Math.max(1 / 12, v.w / full.w));
  const w = full.w * k;
  const h = (v.h / v.w) * w;
  const cx = v.x + v.w / 2;
  const cy = v.y + v.h / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
};

export function usePlotCamera(svgRef: RefObject<SVGSVGElement | null>, full: Box) {
  const [cam, setCam] = useState<Box | null>(null);
  const view = cam ?? full;
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  /** 화면 좌표 → 배치 공간 좌표 */
  const toSpace = useCallback(
    (clientX: number, clientY: number) => {
      const m = svgRef.current?.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    },
    [svgRef],
  );

  /** (cx, cy) 화면 지점을 그대로 두고 k배 확대 */
  const zoomAt = useCallback(
    (k: number, clientX?: number, clientY?: number) => {
      const v = viewRef.current;
      const p = clientX !== undefined && clientY !== undefined ? toSpace(clientX, clientY) : { x: v.x + v.w / 2, y: v.y + v.h / 2 };
      setCam(clampZoom(full, { x: p.x - (p.x - v.x) / k, y: p.y - (p.y - v.y) / k, w: v.w / k, h: v.h / k }));
    },
    [full, toSpace],
  );

  /** 화면 픽셀만큼 이동 */
  const panBy = useCallback(
    (dxPx: number, dyPx: number) => {
      const r = svgRef.current?.getBoundingClientRect();
      if (!r) return;
      const v = viewRef.current;
      const s = Math.max(v.w / r.width, v.h / r.height);
      setCam({ ...v, x: v.x - dxPx * s, y: v.y - dyPx * s });
    },
    [svgRef],
  );

  const reset = useCallback(() => setCam(null), []);

  // 휠: 확대·축소 (트랙패드 두 손가락 가로 이동이 섞이면 이동)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (!e.ctrlKey && !e.metaKey && (Math.abs(e.deltaX) > 0.5 || e.shiftKey)) {
        panBy(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, e.shiftKey ? 0 : -e.deltaY * unit);
        return;
      }
      zoomAt(Math.exp((-e.deltaY * unit) / (e.ctrlKey ? 100 : 400)), e.clientX, e.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [svgRef, zoomAt, panBy]);

  // 터치 두 손가락: 핀치 확대 + 이동
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; cx: number; cy: number } | null>(null);
  const onTouchPointer = useCallback(
    (e: React.PointerEvent, phase: "down" | "move" | "up"): boolean => {
      if (e.pointerType !== "touch") return false;
      const t = touches.current;
      if (phase === "up") {
        t.delete(e.pointerId);
        if (t.size < 2) pinch.current = null;
        return false;
      }
      t.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (t.size !== 2) return false;
      const [a, b] = [...t.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const prev = pinch.current;
      pinch.current = { d, cx, cy };
      if (phase === "move" && prev) {
        panBy(cx - prev.cx, cy - prev.cy);
        if (prev.d > 0) zoomAt(d / prev.d, cx, cy);
      }
      return true;
    },
    [panBy, zoomAt],
  );

  return { view, cam, setCam, toSpace, zoomAt, panBy, reset, onTouchPointer, pinching: () => touches.current.size >= 2 };
}
