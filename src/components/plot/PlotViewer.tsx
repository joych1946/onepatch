"use client";

/**
 * 읽기 전용 배치도 보기 (크루 화면): 휠·두 손가락 확대, 끌어서 이동, + − 전체 버튼.
 * 모델 코드를 가져오지 않는다 (PlotView는 이미 그릴 값).
 */
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { PlotView } from "@/model/stagePlotSchema";
import PlotSvg, { frameMargin } from "./PlotSvg";
import { usePlotCamera } from "./usePlotCamera";

const zb = "rounded border border-neutral-300 bg-white px-2.5 py-1 shadow-sm dark:border-neutral-600 dark:bg-neutral-900";

export default function PlotViewer({ view, className = "h-[60vh] min-h-[320px]" }: { view: PlotView; className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const m = frameMargin(view.unit);
  const full = useMemo(() => ({ x: view.vb.x - m, y: view.vb.y - m, w: view.vb.w + m * 2, h: view.vb.h + m * 2 }), [view.vb, m]);
  const cam = usePlotCamera(svgRef, full);
  const [last, setLast] = useState<{ x: number; y: number } | null>(null);

  const down = (e: RPointerEvent<Element>) => {
    if (cam.onTouchPointer(e, "down")) return setLast(null);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setLast({ x: e.clientX, y: e.clientY });
  };
  const move = (e: RPointerEvent<SVGElement>) => {
    if (cam.onTouchPointer(e, "move") || !last) return;
    cam.panBy(e.clientX - last.x, e.clientY - last.y);
    setLast({ x: e.clientX, y: e.clientY });
  };
  const up = (e: RPointerEvent<SVGElement>) => {
    cam.onTouchPointer(e, "up");
    setLast(null);
  };

  return (
    <div className="relative overflow-hidden rounded-lg border border-neutral-200 bg-white dark:border-neutral-800">
      <PlotSvg
        view={view}
        viewBox={cam.view}
        svgRef={svgRef}
        className={`block w-full touch-none select-none ${className}`}
        style={{ cursor: last ? "grabbing" : "grab" }}
        onItemPointerDown={(_, e) => down(e)}
        onBackgroundPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
      />
      <div className="absolute top-2 right-2 flex gap-1 text-sm text-neutral-900 dark:text-neutral-100">
        <button className={zb} onClick={() => cam.zoomAt(1.4)} aria-label="확대">
          +
        </button>
        <button className={zb} onClick={() => cam.zoomAt(1 / 1.4)} aria-label="축소">
          −
        </button>
        <button className={zb} onClick={cam.reset}>
          전체
        </button>
      </div>
    </div>
  );
}
