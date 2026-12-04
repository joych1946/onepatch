"use client";

/**
 * Show 화면의 "배치도" 탭: 공연장 도면 위에 악기 자리·스테이지박스·인풋 번호를 놓는다.
 * - 모든 변경은 apply(Show 실행 취소·자동 저장 그대로). 표시 글자는 인풋리스트에서 매번 계산한다.
 * - 끌기는 포인터 이벤트로 직접(마우스·터치·펜). 끄는 동안은 미리보기만, 놓을 때 한 번 저장(실행 취소 한 번).
 * - 배치 안 된 자리·채널·박스는 오른쪽 목록에서 끌어 놓거나, 눌러 고른 뒤 도면을 누른다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Show } from "@/model/schema";
import type { Library } from "@/model/library";
import { findSource, libId } from "@/model/library";
import type { NumberMode, PlotBackground, PlotPoint, StagePlot, Venue } from "@/model/stagePlotSchema";
import { applyVenue, createStagePlot, plotUnitOf, setBackground, venueFromPlot } from "@/model/stagePlot";
import { buildPlotView } from "@/model/plotView";
import {
  addLine,
  addRect,
  addText,
  ALIGN_LABEL,
  alignItems,
  draftSpots,
  looseChannels,
  moveItems,
  placeBox,
  placeSpot,
  pruneStale,
  removeItems,
  scaleItems,
  spotFromChannel,
  type AlignMode,
} from "@/model/plotSpots";
import PlotSvg, { frameMargin, itemBounds } from "./PlotSvg";
import PlotSetup from "./PlotSetup";
import PlotSide, { type Armed } from "./PlotSide";
import { usePlotCamera } from "./usePlotCamera";
import { isTypingTarget } from "@/lib/download";

type Props = {
  show: Show;
  apply: (fn: (s: Show) => Show) => void;
  library: Library | null;
  updateLibrary: (fn: (l: Library) => Library) => void;
  onMessage: (text: string) => void;
};

type Tool = "select" | "text" | "line" | "rect";
const TOOL_LABEL: Record<Tool, string> = { select: "선택·옮기기", text: "글자", line: "선", rect: "사각형" };
const TOOL_HINT: Record<Tool, string> = {
  select: "",
  text: "글자를 넣을 곳을 누르세요.",
  line: "점을 차례로 누르고, 마지막 점에서 두 번 누르거나 Enter로 끝내세요 (Esc 취소).",
  rect: "끌어서 사각형(라이저·구역)을 그리세요.",
};
const NUMBER_LABEL: Record<NumberMode, string> = { channel: "채널 번호", port: "스테이지박스 포트", both: "둘 다" };

type Drag =
  | { mode: "move"; keys: string[]; start: PlotPoint; moved: boolean }
  | { mode: "band"; start: PlotPoint; cur: PlotPoint; add: boolean }
  | { mode: "pan"; last: { x: number; y: number } }
  | { mode: "rect"; start: PlotPoint; cur: PlotPoint };

export default function StagePlotView({ show, apply, library, updateLibrary, onMessage }: Props) {
  const plot = show.stagePlot;
  const [setupOpen, setSetupOpen] = useState(false);
  const venues = library?.venues ?? [];

  /** 악기군 이름 (내 라이브러리의 소스 → 악기군) — 자리 초안의 이름 */
  const groupOf = useCallback(
    (source: string) => {
      if (!library) return null;
      const f = findSource(library, source);
      return f ? (library.groups.find((g) => g.id === f.src.groupId)?.name ?? null) : null;
    },
    [library],
  );

  const setPlot = useCallback(
    (fn: (p: StagePlot) => StagePlot) => apply((s) => (s.stagePlot ? { ...s, stagePlot: fn(pruneStale(s.stagePlot, s)) } : s)),
    [apply],
  );

  const saveVenue = (name: string, p: StagePlot) => {
    const same = venues.find((v) => v.name.trim() === name.trim());
    if (same && !confirm(`내 공연장에 “${name}”이(가) 이미 있습니다. 바꿔 저장할까요?`)) return;
    const v = venueFromPlot(same?.id ?? libId("venue"), name, p, show);
    updateLibrary((l) => ({ ...l, venues: same ? l.venues.map((x) => (x.id === same.id ? v : x)) : [...l.venues, v] }));
    onMessage(`공연장 “${name}”을(를) 내 라이브러리에 저장했습니다 (스테이지박스 위치 ${v.boxes.length}개). 다른 Show의 배치도에서 고를 수 있습니다.`);
  };

  /** 처음 만들 때는 인풋리스트로 자리 초안을 만들어 배치 안 된 목록에 둔다 */
  const firstPlot = (base: StagePlot, s: Show = show) => draftSpots(s, base, groupOf);
  const applyBackground = (bg: PlotBackground | null, venueName: string | null) => {
    setSetupOpen(false);
    const next = plot ? setBackground(plot, bg) : firstPlot(createStagePlot(bg));
    apply((s) => ({ ...s, stagePlot: next }));
    if (!plot) onMessage(`자리 초안 ${next.spots.length}개를 만들었습니다. 오른쪽 “배치 안 된 것”에서 끌어 도면 위에 놓으세요.`);
    if (venueName) saveVenue(venueName, next);
  };
  const pickVenue = (v: Venue) => {
    setSetupOpen(false);
    apply((s) => ({ ...s, stagePlot: s.stagePlot ? applyVenue(s.stagePlot, v, s) : firstPlot(applyVenue(undefined, v, s), s) }));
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
        <p className="mb-4 text-neutral-500">
          공연장 도면을 깔고 악기 자리·스테이지박스·인풋 번호를 놓아 음향 크루에게 주는 문서입니다. 인풋리스트의 연주자/파트·악기군으로 자리 초안을 만들어 드리고, 인풋리스트를 고치면 번호가 따라 바뀝니다.
        </p>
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
    <>
      <Editor
        show={show}
        plot={plot}
        setPlot={setPlot}
        groupOf={groupOf}
        onSetup={() => setSetupOpen(true)}
        onSaveVenue={() => {
          const name = prompt("내 라이브러리에 저장할 공연장 이름 (도면·돌리기·자르기·스테이지박스 위치)", show.venue || plot.background?.fileName.replace(/\.[^.]+$/, "") || "");
          if (name?.trim()) saveVenue(name.trim(), plot);
        }}
        canSaveVenue={!!library}
        onMessage={onMessage}
        overlay={setupOpen}
      />
      {setup}
    </>
  );
}

function Editor({
  show,
  plot,
  setPlot,
  groupOf,
  onSetup,
  onSaveVenue,
  canSaveVenue,
  onMessage,
  overlay,
}: {
  show: Show;
  plot: StagePlot;
  setPlot: (fn: (p: StagePlot) => StagePlot) => void;
  groupOf: (source: string) => string | null;
  onSetup: () => void;
  onSaveVenue: () => void;
  canSaveVenue: boolean;
  onMessage: (t: string) => void;
  overlay: boolean;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [tool, setTool] = useState<Tool>("select");
  const [armed, setArmed] = useState<Armed | null>(null);
  const [multi, setMulti] = useState(false);
  const [linePts, setLinePts] = useState<PlotPoint[]>([]);
  const [hover, setHover] = useState<PlotPoint | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [delta, setDelta] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const spaceDown = useRef(false);

  // 끄는 동안의 미리보기
  const shown = useMemo(() => (drag?.mode === "move" && (delta.dx || delta.dy) ? moveItems(plot, drag.keys, delta.dx, delta.dy, show) : plot), [plot, drag, delta, show]);
  const view = useMemo(() => buildPlotView(show, shown), [show, shown]);
  const u = view.unit;
  const svgRef = useRef<SVGSVGElement>(null);
  const m = frameMargin(u);
  const full = useMemo(() => ({ x: view.vb.x - m, y: view.vb.y - m, w: view.vb.w + m * 2, h: view.vb.h + m * 2 }), [view.vb, m]);
  const cam = usePlotCamera(svgRef, full);
  const sel = useMemo(() => [...selected].filter((k) => view.items.some((it) => it.key === k)), [selected, view.items]);

  const toSpace = (e: { clientX: number; clientY: number }) => cam.toSpace(e.clientX, e.clientY);
  const commit = (fn: (p: StagePlot) => StagePlot) => setPlot(fn);

  /* ───── 놓기 (목록에서) ───── */
  const spotAt = (p: PlotPoint) =>
    [...view.items].reverse().find((it) => it.kind === "spot" || it.kind === "caption" ? (() => {
      const b = itemBounds(it, u);
      return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    })() : false);

  const placeArmed = (a: Armed, p: PlotPoint) => {
    if (a.kind === "spot") commit((x) => placeSpot(x, a.id, p));
    else if (a.kind === "box") commit((x) => placeBox(x, a.id, p));
    else {
      const ch = show.inputs.find((c) => c.id === a.id);
      if (!ch) return;
      // 자리 위에 놓으면 그 자리에, 빈 곳이면 새 자리
      const target = spotAt(p);
      if (target) {
        const spotId = target.key.slice(5);
        commit((x) => ({ ...x, spots: x.spots.map((s) => (s.id === spotId ? { ...s, channelIds: [...s.channelIds, ch.id] } : s)) }));
        onMessage(`Ch ${ch.number} ${ch.source}을(를) “${plot.spots.find((s) => s.id === spotId)?.name}” 자리에 넣었습니다.`);
      } else commit((x) => spotFromChannel(x, ch, p).plot);
    }
    setArmed(null);
  };

  /** 목록 항목을 끌어 도면에 놓기 (손잡이에서 시작) */
  const startListDrag = (a: Armed, label: string, e: React.PointerEvent) => {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setGhost({ x: ev.clientX, y: ev.clientY, label });
    const up = (ev: PointerEvent) => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      target.removeEventListener("pointercancel", up);
      setGhost(null);
      const r = svgRef.current?.getBoundingClientRect();
      if (r && ev.type === "pointerup" && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) placeArmed(a, toSpace(ev));
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
    target.addEventListener("pointercancel", up);
    setGhost({ x: e.clientX, y: e.clientY, label });
  };

  /* ───── 도면 위 포인터 ───── */
  const finishLine = () => {
    if (linePts.length >= 2) {
      const r = addLine(plot, linePts);
      commit(() => r.plot);
      setSelected(new Set([r.key]));
    }
    setLinePts([]);
    setTool("select");
  };

  const onItemDown = (key: string, e: RPointerEvent<SVGGElement>) => {
    if (tool !== "select" || armed) return onBgDown(e);
    if (cam.onTouchPointer(e, "down")) return cancelDrag();
    svgRef.current?.setPointerCapture(e.pointerId);
    const toggle = e.shiftKey || e.metaKey || e.ctrlKey || multi;
    let next: Set<string>;
    if (toggle) {
      next = new Set(selected);
      if (next.has(key)) next.delete(key);
      else next.add(key);
    } else next = selected.has(key) ? new Set(selected) : new Set([key]);
    setSelected(next);
    if (next.has(key)) setDrag({ mode: "move", keys: [...next], start: toSpace(e), moved: false });
  };

  const onBgDown = (e: RPointerEvent<SVGElement>) => {
    if (cam.onTouchPointer(e, "down")) return cancelDrag();
    if (e.button === 2) return;
    const p = toSpace(e);
    svgRef.current?.setPointerCapture(e.pointerId);
    if (armed) return placeArmed(armed, p);
    if (tool === "text") {
      const r = addText(plot, p, "메모");
      commit(() => r.plot);
      setSelected(new Set([r.key]));
      setTool("select");
      return;
    }
    if (tool === "line") {
      // 마지막 점을 다시 누르면(두 번 누르기) 끝
      const last = linePts[linePts.length - 1];
      if (linePts.length >= 2 && last && Math.hypot(last.x - p.x, last.y - p.y) < u * 0.8) return finishLine();
      setLinePts((pts) => [...pts, p]);
      return;
    }
    if (tool === "rect") return setDrag({ mode: "rect", start: p, cur: p });
    const panning = e.pointerType === "touch" || e.button === 1 || spaceDown.current;
    if (panning) return setDrag({ mode: "pan", last: { x: e.clientX, y: e.clientY } });
    const add = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!add) setSelected(new Set());
    setDrag({ mode: "band", start: p, cur: p, add });
  };

  const onMove = (e: RPointerEvent<SVGElement>) => {
    if (cam.onTouchPointer(e, "move")) return;
    if (tool === "line" && linePts.length) setHover(toSpace(e));
    if (!drag) return;
    if (drag.mode === "pan") {
      cam.panBy(e.clientX - drag.last.x, e.clientY - drag.last.y);
      setDrag({ ...drag, last: { x: e.clientX, y: e.clientY } });
      return;
    }
    const p = toSpace(e);
    if (drag.mode === "move") {
      const dx = p.x - drag.start.x;
      const dy = p.y - drag.start.y;
      // 손 떨림(누르기)은 옮기기로 보지 않는다
      if (!drag.moved && Math.hypot(dx, dy) < u * 0.25) return;
      if (!drag.moved) setDrag({ ...drag, moved: true });
      setDelta({ dx, dy });
    } else setDrag({ ...drag, cur: p });
  };

  const cancelDrag = () => {
    setDrag(null);
    setDelta({ dx: 0, dy: 0 });
  };

  const onUp = (e: RPointerEvent<SVGElement>) => {
    cam.onTouchPointer(e, "up");
    if (!drag) return;
    if (drag.mode === "move" && drag.moved && (delta.dx || delta.dy)) {
      const { dx, dy } = delta;
      commit((x) => moveItems(x, drag.keys, dx, dy, show));
    } else if (drag.mode === "band") {
      const b = { x: Math.min(drag.start.x, drag.cur.x), y: Math.min(drag.start.y, drag.cur.y), w: Math.abs(drag.cur.x - drag.start.x), h: Math.abs(drag.cur.y - drag.start.y) };
      if (b.w > u * 0.3 || b.h > u * 0.3) {
        const hit = view.items.filter((it) => {
          const r = itemBounds(it, u);
          return r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
        });
        setSelected(new Set([...(drag.add ? selected : []), ...hit.map((it) => it.key)]));
      }
    } else if (drag.mode === "rect") {
      const { start, cur } = drag;
      if (Math.abs(cur.x - start.x) > u * 0.5 && Math.abs(cur.y - start.y) > u * 0.5) {
        const r = addRect(plot, start, cur, "라이저");
        commit(() => r.plot);
        setSelected(new Set([r.key]));
      }
      setTool("select");
    }
    cancelDrag();
  };

  /* ───── 선택한 것 바꾸기 ───── */
  const step = plotUnitOf(plot.background);
  const scale = (what: "scale" | "font", k: number) => sel.length && commit((x) => scaleItems(x, sel, what, k));
  const align = (mode: AlignMode) => {
    const sizes = new Map(view.items.map((it) => [it.key, itemBounds(it, u)]));
    commit((x) => alignItems(x, sel, mode, show, (k) => sizes.get(k) ?? null));
  };
  const unplace = () => {
    commit((x) => removeItems(x, sel));
    setSelected(new Set());
  };

  /* ───── 키보드 ───── */
  const escLayer = sel.length > 0 || tool !== "select" || !!armed || linePts.length > 0;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTypingTarget(e.target)) spaceDown.current = e.type === "keydown";
      if (e.type !== "keydown" || e.defaultPrevented || overlay || isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === "Escape") {
        if (linePts.length) setLinePts([]);
        else if (armed) setArmed(null);
        else if (tool !== "select") setTool("select");
        else if (selected.size) setSelected(new Set());
        else return;
      } else if (k === "Enter" && tool === "line") finishLine();
      else if ((k === "Delete" || k === "Backspace") && sel.length) unplace();
      else if (k.startsWith("Arrow") && sel.length) {
        const d = e.shiftKey ? step * 2 : step * 0.2;
        const dx = k === "ArrowLeft" ? -d : k === "ArrowRight" ? d : 0;
        const dy = k === "ArrowUp" ? -d : k === "ArrowDown" ? d : 0;
        commit((x) => moveItems(x, sel, dx, dy, show));
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  });

  const loose = looseChannels(show, plot);
  const spotsTotal = plot.spots.length;
  const placedSpots = plot.spots.filter((s) => s.pos).length;

  const btn = "rounded border border-neutral-300 px-2.5 py-1 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800";
  const on = "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200";
  const zb = "rounded border border-neutral-300 bg-white/90 px-2 py-0.5 shadow-sm hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900/90";

  const band = drag?.mode === "band" || drag?.mode === "rect" ? { x: Math.min(drag.start.x, drag.cur.x), y: Math.min(drag.start.y, drag.cur.y), w: Math.abs(drag.cur.x - drag.start.x), h: Math.abs(drag.cur.y - drag.start.y) } : null;
  const hint = armed ? "도면에서 놓을 곳을 누르세요 (Esc 취소). 채널은 자리 위에 놓으면 그 자리에 들어갑니다." : TOOL_HINT[tool];

  return (
    <div>
      {escLayer && <span data-esc-layer hidden />}
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button className={btn} onClick={onSetup} title="도면 바꾸기, 객석 방향, 회전, 자르기, 흐리게, 내 공연장">
          {plot.background ? "도면 맞추기·바꾸기…" : "도면 올리기…"}
        </button>
        <label className="flex items-center gap-1">
          번호
          <select className="rounded border border-neutral-300 bg-transparent px-1.5 py-1 dark:border-neutral-700" value={plot.numberMode} onChange={(e) => setPlot((p) => ({ ...p, numberMode: e.target.value as NumberMode }))} aria-label="마이크 인풋 번호 표시">
            {(Object.keys(NUMBER_LABEL) as NumberMode[]).map((k) => (
              <option key={k} value={k}>
                {NUMBER_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5" title="기본: 객석에서 무대를 볼 때 오른쪽이 상수, 왼쪽이 하수">
          <input type="checkbox" checked={plot.sideFlip} onChange={(e) => setPlot((p) => ({ ...p, sideFlip: e.target.checked }))} />
          상수·하수 반대로
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={plot.sideEn} onChange={(e) => setPlot((p) => ({ ...p, sideEn: e.target.checked }))} />
          영문 병기
        </label>
        <span className="ml-auto" />
        <button className={btn} disabled={!canSaveVenue} onClick={onSaveVenue} title="도면·돌리기·자르기와 지금 놓은 스테이지박스 위치를 내 라이브러리에">
          공연장으로 저장…
        </button>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {(Object.keys(TOOL_LABEL) as Tool[]).map((t) => (
          <button
            key={t}
            className={`${btn} ${tool === t ? on : ""}`}
            aria-pressed={tool === t}
            onClick={() => {
              setLinePts([]);
              setArmed(null);
              setTool(t);
            }}
          >
            {TOOL_LABEL[t]}
          </button>
        ))}
        {tool === "line" && linePts.length >= 2 && (
          <button className={`${btn} ${on}`} onClick={finishLine}>
            선 끝내기 <kbd>Enter</kbd>
          </button>
        )}
        <button className={`${btn} ${multi ? on : ""}`} aria-pressed={multi} onClick={() => setMulti((v) => !v)} title="누를 때마다 선택에 더하고 빼기 (폰·태블릿). 마우스는 Shift+클릭, 빈 곳을 끌어 범위 선택">
          여러 개 선택
        </button>
        <span className="mx-1 h-5 w-px bg-neutral-300 dark:bg-neutral-700" />
        <span className="text-neutral-500">{sel.length ? `${sel.length}개 선택` : "선택 없음"}</span>
        <button className={btn} disabled={!sel.length} onClick={() => scale("scale", 1 / 1.15)} aria-label="크기 줄이기">
          크기 −
        </button>
        <button className={btn} disabled={!sel.length} onClick={() => scale("scale", 1.15)} aria-label="크기 키우기">
          크기 +
        </button>
        <button className={btn} disabled={!sel.length} onClick={() => scale("font", 1 / 1.15)} aria-label="글자 줄이기">
          글자 −
        </button>
        <button className={btn} disabled={!sel.length} onClick={() => scale("font", 1.15)} aria-label="글자 키우기">
          글자 +
        </button>
        <select
          className="rounded border border-neutral-300 bg-transparent px-1.5 py-1 disabled:opacity-40 dark:border-neutral-700"
          value=""
          disabled={sel.length < 2}
          onChange={(e) => e.target.value && align(e.target.value as AlignMode)}
          aria-label="정렬"
        >
          <option value="">정렬…</option>
          {(Object.keys(ALIGN_LABEL) as AlignMode[]).map((k) => (
            <option key={k} value={k} disabled={k.startsWith("spread") && sel.length < 3}>
              {ALIGN_LABEL[k]}
              {k.startsWith("spread") && sel.length < 3 ? " (3개 이상)" : ""}
            </option>
          ))}
        </select>
        <button className={btn} disabled={!sel.length} onClick={unplace} title="자리·박스는 목록으로, 메모·선·사각형은 지우기 (Delete)">
          배치 해제 <kbd>Del</kbd>
        </button>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_400px]">
        <div className="relative min-w-0 rounded border border-neutral-300 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800">
          <PlotSvg
            view={view}
            viewBox={cam.view}
            svgRef={svgRef}
            selected={new Set(sel)}
            className="block h-[70vh] min-h-[380px] w-full touch-none select-none"
            style={{ cursor: armed || tool !== "select" ? "crosshair" : drag?.mode === "pan" ? "grabbing" : "default" }}
            onItemPointerDown={onItemDown}
            onBackgroundPointerDown={onBgDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
          >
            {band && <rect x={band.x} y={band.y} width={band.w} height={band.h} fill={drag?.mode === "rect" ? "rgb(0 0 0 / 0.06)" : "rgb(37 99 235 / 0.08)"} stroke="#2563eb" strokeWidth={u * 0.1} strokeDasharray={`${u * 0.4} ${u * 0.3}`} pointerEvents="none" />}
            {linePts.length > 0 && (
              <polyline
                points={[...linePts, ...(hover ? [hover] : [])].map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke="#2563eb"
                strokeWidth={u * 0.18}
                pointerEvents="none"
              />
            )}
          </PlotSvg>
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
          {hint && <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-blue-600 px-2.5 py-1 text-xs text-white shadow">{hint}</div>}
        </div>

        <PlotSide
          show={show}
          plot={plot}
          setPlot={setPlot}
          selected={sel}
          setSelected={(s) => setSelected(new Set(s))}
          armed={armed}
          setArmed={(a) => {
            setTool("select");
            setArmed(a);
          }}
          startListDrag={startListDrag}
          loose={loose}
          onDraft={() => setPlot((p) => draftSpots(show, p, groupOf))}
          onRedraft={() => {
            if (!confirm("자리를 모두 지우고 인풋리스트로 초안을 다시 만들까요? 놓은 자리도 목록으로 돌아갑니다.")) return;
            setPlot((p) => draftSpots(show, { ...p, spots: [] }, groupOf));
            setSelected(new Set());
          }}
          onAlign={align}
        />
      </div>

      <p className="mt-2 text-xs text-neutral-500">
        자리 {placedSpots}/{spotsTotal} 배치 · 휠 확대·축소, 두 손가락 이동·핀치, 빈 곳 끌기 = 범위 선택(Space+끌기·가운데 버튼 = 이동) · 방향키 미세 이동(Shift 크게) · Delete 배치 해제 · Esc 선택 해제 · 실행 취소 ⌘Z
      </p>

      {ghost && (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white shadow-lg" style={{ left: ghost.x, top: ghost.y }}>
          {ghost.label}
        </div>
      )}
    </div>
  );
}
