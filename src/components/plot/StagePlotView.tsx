"use client";

/**
 * Show 화면의 "배치도" 탭: 공연장 도면 위에 악기 자리·스테이지박스·인풋 번호를 놓는다.
 * 모든 변경은 apply(Show 실행 취소·자동 저장 그대로). 표시 글자는 인풋리스트에서 매번 계산한다.
 */
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Show } from "@/model/schema";
import type { Library } from "@/model/library";
import { libId } from "@/model/library";
import type { PlotBackground, StagePlot, Venue } from "@/model/stagePlotSchema";
import { applyVenue, createStagePlot, setBackground, venueFromPlot } from "@/model/stagePlot";
import { buildPlotView } from "@/model/plotView";
import PlotSvg, { frameMargin } from "./PlotSvg";
import PlotSetup from "./PlotSetup";
import { usePlotCamera } from "./usePlotCamera";

type Props = {
  show: Show;
  apply: (fn: (s: Show) => Show) => void;
  library: Library | null;
  updateLibrary: (fn: (l: Library) => Library) => void;
  onMessage: (text: string) => void;
};

export default function StagePlotView({ show, apply, library, updateLibrary, onMessage }: Props) {
  const plot = show.stagePlot;
  const [setupOpen, setSetupOpen] = useState(false);
  const venues = library?.venues ?? [];

  const setPlot = (fn: (p: StagePlot) => StagePlot) => apply((s) => (s.stagePlot ? { ...s, stagePlot: fn(s.stagePlot) } : s));

  const saveVenue = (name: string, p: StagePlot) => {
    const same = venues.find((v) => v.name.trim() === name.trim());
    if (same && !confirm(`내 공연장에 “${name}”이(가) 이미 있습니다. 바꿔 저장할까요?`)) return;
    const v = venueFromPlot(same?.id ?? libId("venue"), name, p, show);
    updateLibrary((l) => ({ ...l, venues: same ? l.venues.map((x) => (x.id === same.id ? v : x)) : [...l.venues, v] }));
    onMessage(`공연장 “${name}”을(를) 내 라이브러리에 저장했습니다 (스테이지박스 위치 ${v.boxes.length}개). 다른 Show의 배치도에서 고를 수 있습니다.`);
  };

  const applyBackground = (bg: PlotBackground | null, venueName: string | null) => {
    setSetupOpen(false);
    const next = plot ? setBackground(plot, bg) : createStagePlot(bg);
    apply((s) => ({ ...s, stagePlot: next }));
    if (venueName) saveVenue(venueName, next);
  };
  const pickVenue = (v: Venue) => {
    setSetupOpen(false);
    apply((s) => ({ ...s, stagePlot: applyVenue(s.stagePlot, v, s) }));
    onMessage(`공연장 “${v.name}”의 도면과 스테이지박스 기본 위치를 불러왔습니다.`);
  };
  const deleteVenue = (v: Venue) => updateLibrary((l) => ({ ...l, venues: l.venues.filter((x) => x.id !== v.id) }));

  const setup = setupOpen && (
    <PlotSetup
      initial={plot?.background ?? null}
      venues={venues}
      defaultVenueName={show.venue}
      onApply={applyBackground}
      onPickVenue={pickVenue}
      onDeleteVenue={deleteVenue}
      onClose={() => setSetupOpen(false)}
    />
  );

  const btn = "rounded border border-neutral-300 px-3 py-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800";

  if (!plot)
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 p-6 dark:border-neutral-700">
        <h2 className="mb-1 text-base font-semibold">배치도</h2>
        <p className="mb-4 text-neutral-500">공연장 도면을 깔고 악기 자리·스테이지박스·인풋 번호를 놓아 음향 크루에게 주는 문서입니다. 인풋리스트를 고치면 번호가 따라 바뀝니다.</p>
        <div className="flex flex-wrap gap-2">
          <button className="rounded border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white" onClick={() => setSetupOpen(true)}>
            도면 올리기 (PNG·JPG·PDF)
          </button>
          <button className={btn} onClick={() => applyBackground(null, null)}>
            빈 무대로 시작
          </button>
        </div>
        {venues.length > 0 && (
          <div className="mt-4">
            <div className="mb-1 text-xs text-neutral-500">내 공연장에서 고르기</div>
            <div className="flex flex-wrap gap-1.5">
              {venues.map((v) => (
                <button key={v.id} className={btn} onClick={() => pickVenue(v)}>
                  {v.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {setup}
      </div>
    );

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button className={btn} onClick={() => setSetupOpen(true)} title="도면 바꾸기, 객석 방향, 회전, 자르기, 흐리게, 내 공연장">
          {plot.background ? "도면 맞추기·바꾸기…" : "도면 올리기…"}
        </button>
        <label className="flex items-center gap-1.5" title="기본: 객석에서 무대를 볼 때 오른쪽이 상수, 왼쪽이 하수">
          <input type="checkbox" checked={plot.sideFlip} onChange={(e) => setPlot((p) => ({ ...p, sideFlip: e.target.checked }))} />
          상수·하수 반대로
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={plot.sideEn} onChange={(e) => setPlot((p) => ({ ...p, sideEn: e.target.checked }))} />
          영문 병기 (US/DS/SL/SR)
        </label>
        <span className="ml-auto" />
        <button
          className={btn}
          disabled={!library}
          onClick={() => {
            const name = prompt("내 라이브러리에 저장할 공연장 이름 (도면·돌리기·자르기·스테이지박스 위치)", show.venue || plot.background?.fileName.replace(/\.[^.]+$/, "") || "");
            if (name?.trim()) saveVenue(name.trim(), plot);
          }}
        >
          공연장으로 저장…
        </button>
      </div>
      <PlotCanvas show={show} plot={plot} />
      {setup}
    </div>
  );
}

function PlotCanvas({ show, plot }: { show: Show; plot: StagePlot }) {
  const view = useMemo(() => buildPlotView(show, plot), [show, plot]);
  const svgRef = useRef<SVGSVGElement>(null);
  const m = frameMargin(view.unit);
  const full = useMemo(() => ({ x: view.vb.x - m, y: view.vb.y - m, w: view.vb.w + m * 2, h: view.vb.h + m * 2 }), [view.vb, m]);
  const cam = usePlotCamera(svgRef, full);
  const pan = useRef<{ x: number; y: number } | null>(null);

  const down = (e: RPointerEvent<SVGElement>) => {
    if (cam.onTouchPointer(e, "down")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pan.current = { x: e.clientX, y: e.clientY };
  };
  const move = (e: RPointerEvent<SVGElement>) => {
    if (cam.onTouchPointer(e, "move")) {
      pan.current = null;
      return;
    }
    if (!pan.current) return;
    cam.panBy(e.clientX - pan.current.x, e.clientY - pan.current.y);
    pan.current = { x: e.clientX, y: e.clientY };
  };
  const up = (e: RPointerEvent<SVGElement>) => {
    cam.onTouchPointer(e, "up");
    pan.current = null;
  };

  const zb = "rounded border border-neutral-300 bg-white/90 px-2 py-0.5 shadow-sm hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900/90";
  return (
    <div className="relative rounded border border-neutral-300 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800">
      <PlotSvg
        view={view}
        viewBox={cam.view}
        svgRef={svgRef}
        className="block h-[68vh] min-h-[360px] w-full touch-none select-none"
        onBackgroundPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        style={{ cursor: "grab" }}
      />
      <div className="absolute top-2 right-2 flex gap-1 text-sm">
        <button className={zb} onClick={() => cam.zoomAt(1.25)} aria-label="확대">
          +
        </button>
        <button className={zb} onClick={() => cam.zoomAt(0.8)} aria-label="축소">
          −
        </button>
        <button className={zb} onClick={cam.reset} title="전체 보기">
          전체
        </button>
      </div>
    </div>
  );
}
