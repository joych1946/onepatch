"use client";

/**
 * 배치도 옆 칸: 배치 안 된 것(자리·채널·스테이지박스) 목록 + 고른 것의 정보.
 * 자리를 고르면 그 자리의 채널 표(Ch, 소스, 마이크, 스탠드, 포트)와 이름 바꾸기·펼치기·나누기·채널 옮기기.
 */
import { useState, type PointerEvent as RPointerEvent } from "react";
import type { InputChannel, Show } from "@/model/schema";
import type { StagePlot } from "@/model/stagePlotSchema";
import { plotUnitOf } from "@/model/stagePlot";
import { micName, resolveStand } from "@/model/derive";
import { formatNumberList, keyKind, mergeSpots, moveChannel, portText, setExpanded, splitSpot, spotChannels, spotFromChannel, type AlignMode } from "@/model/plotSpots";

export type Armed = { kind: "spot" | "chan" | "box"; id: string };

type Props = {
  show: Show;
  plot: StagePlot;
  setPlot: (fn: (p: StagePlot) => StagePlot) => void;
  selected: string[];
  setSelected: (keys: string[]) => void;
  armed: Armed | null;
  setArmed: (a: Armed | null) => void;
  startListDrag: (a: Armed, label: string, e: RPointerEvent) => void;
  loose: InputChannel[];
  onDraft: () => void;
  onRedraft: () => void;
  onAlign: (m: AlignMode) => void;
};

const btn = "rounded border border-neutral-300 px-2 py-0.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800";

export default function PlotSide(p: Props) {
  const { show, plot, armed } = p;
  const unplacedSpots = plot.spots.filter((s) => !s.pos);
  const placedBoxIds = new Set(plot.boxes.map((b) => b.stageBoxId));
  const unplacedBoxes = show.stageBoxes.filter((b) => !placedBoxIds.has(b.id));
  const none = !unplacedSpots.length && !p.loose.length && !unplacedBoxes.length;

  // 고른 자리 (도면에서 고른 것, 또는 목록에서 고른 배치 안 된 자리)
  const spotIds = [...new Set(p.selected.flatMap((k) => (keyKind(k) === "spot" ? [k.slice(5)] : keyKind(k) === "ch" ? [k.split(":")[1]] : [])))];
  const focusSpotId = spotIds.length === 1 ? spotIds[0] : !p.selected.length && armed?.kind === "spot" ? armed.id : null;
  const focusSpot = plot.spots.find((s) => s.id === focusSpotId);
  const single = p.selected.length === 1 ? p.selected[0] : null;

  const item = (a: Armed, label: string, sub: string) => {
    const isArmed = armed?.kind === a.kind && armed.id === a.id;
    return (
      <li key={`${a.kind}:${a.id}`} className={`flex items-stretch rounded border ${isArmed ? "border-blue-600 bg-blue-50 dark:bg-blue-950" : "border-neutral-200 dark:border-neutral-700"}`}>
        <span
          className="flex w-6 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-400 select-none"
          onPointerDown={(e) => p.startListDrag(a, label, e)}
          title="끌어서 도면에 놓기"
          aria-hidden
        >
          ⠿
        </span>
        <button className="min-w-0 flex-1 px-1.5 py-1 text-left" onClick={() => p.setArmed(isArmed ? null : a)} title="누른 뒤 도면에서 놓을 곳을 누르세요">
          <span className="font-medium">{label}</span> <span className="text-xs text-neutral-500">{sub}</span>
        </button>
      </li>
    );
  };

  return (
    <aside className="min-w-0 space-y-4 text-sm">
      <section>
        <h3 className="mb-1 flex items-center gap-2 font-semibold">
          배치 안 된 것
          <button className={`${btn} ml-auto text-xs font-normal`} onClick={p.onRedraft} title="인풋리스트의 연주자/파트·악기군으로 자리를 다시 만들기">
            자리 초안 다시 만들기
          </button>
        </h3>
        {none && <p className="text-neutral-500">모두 배치했습니다.</p>}
        {unplacedSpots.length > 0 && (
          <ul className="mb-2 space-y-1">
            {unplacedSpots.map((s) => {
              const chans = spotChannels(show, s);
              return item({ kind: "spot", id: s.id }, s.name || "자리", chans.length ? `Ch ${formatNumberList(chans.map((c) => c.number))}` : "채널 없음");
            })}
          </ul>
        )}
        {p.loose.length > 0 && (
          <>
            <div className="mb-1 flex items-center gap-2 text-xs text-neutral-500">
              자리에 없는 채널 {p.loose.length}
              <button className={`${btn} ml-auto`} onClick={p.onDraft} title="연주자/파트·악기군으로 묶어 자리 목록에 넣기 (같은 이름의 자리가 있으면 그 자리에)">
                자리로 묶기
              </button>
            </div>
            <ul className="mb-2 max-h-48 space-y-1 overflow-auto">{p.loose.map((c) => item({ kind: "chan", id: c.id }, `Ch ${c.number}`, c.source))}</ul>
          </>
        )}
        {unplacedBoxes.length > 0 && <ul className="space-y-1">{unplacedBoxes.map((b) => item({ kind: "box", id: b.id }, `▣ ${b.name}`, `${b.inputs}in/${b.outputs}out`))}</ul>}
      </section>

      {spotIds.length > 1 && (
        <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
          <div className="mb-1.5 font-semibold">자리 {spotIds.length}개 선택</div>
          <button
            className={btn}
            onClick={() => {
              p.setPlot((x) => mergeSpots(x, spotIds));
              p.setSelected([`spot:${spotIds[0]}`]);
            }}
          >
            자리 합치기
          </button>
          <span className="ml-2 text-xs text-neutral-500">첫 자리 이름·위치로</span>
        </section>
      )}

      {focusSpot && <SpotPanel key={focusSpot.id} {...p} spotId={focusSpot.id} />}

      {single && keyKind(single) === "text" && <TextPanel {...p} id={single.slice(5)} />}
      {single && keyKind(single) === "rect" && <RectPanel {...p} id={single.slice(5)} />}
      {single && keyKind(single) === "line" && <LinePanel {...p} id={single.slice(5)} />}
      {single && keyKind(single) === "box" && <BoxPanel {...p} id={single.slice(4)} />}
      {p.selected.length > 1 && (
        <p className="text-xs text-neutral-500">
          여러 개를 고르면 위 도구줄의 크기·글자·정렬·배치 해제를 함께 적용합니다. 마우스: Shift+클릭으로 더하고 빼기, 빈 곳을 끌어 범위 선택.
        </p>
      )}
    </aside>
  );
}

/** 입력 중에는 화면에만, Enter·포커스 잃을 때 반영 */
function Draft({ value, onCommit, multiline, ...rest }: { value: string; onCommit: (v: string) => void; multiline?: boolean } & { className?: string; "aria-label"?: string; placeholder?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  const common = {
    ...rest,
    value: draft ?? value,
    onBlur: commit,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.nativeEvent.isComposing && !(multiline && e.shiftKey)) {
        e.preventDefault();
        commit();
      }
      if (e.key === "Escape") setDraft(null);
    },
  };
  return multiline ? <textarea rows={3} {...common} /> : <input {...common} />;
}

const input = "w-full rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700";

function SpotPanel({ show, plot, setPlot, setSelected, spotId }: Props & { spotId: string }) {
  const spot = plot.spots.find((s) => s.id === spotId)!;
  const chans = spotChannels(show, spot);
  const [checked, setChecked] = useState<string[]>([]);
  const others = plot.spots.filter((s) => s.id !== spotId);
  const th = "px-1 py-0.5 text-left font-medium text-neutral-500";
  return (
    <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="mb-2 flex items-center gap-2">
        <Draft className={`${input} font-semibold`} value={spot.name} onCommit={(v) => setPlot((x) => ({ ...x, spots: x.spots.map((s) => (s.id === spotId ? { ...s, name: v.trim() } : s)) }))} aria-label="자리 이름" />
      </div>
      <div className="mb-2 flex flex-wrap gap-1">
        <button className={btn} onClick={() => setPlot((x) => setExpanded(x, spotId, !spot.expanded))} disabled={!spot.pos} title="채널마다 작은 표지로 따로 놓기">
          {spot.expanded ? "접기 (한 자리로)" : "펼치기 (채널마다)"}
        </button>
        <button className={btn} disabled={!spot.pos} onClick={() => setPlot((x) => ({ ...x, spots: x.spots.map((s) => (s.id === spotId ? { ...s, pos: null } : s)) }))}>
          배치 해제
        </button>
        <button
          className={btn}
          onClick={() => {
            if (chans.length && !confirm(`“${spot.name}” 자리를 지울까요? 채널 ${chans.length}개는 “자리에 없는 채널”로 갑니다.`)) return;
            setPlot((x) => ({ ...x, spots: x.spots.filter((s) => s.id !== spotId) }));
            setSelected([]);
          }}
        >
          자리 지우기
        </button>
      </div>
      <div className="overflow-x-auto">
      <table className="w-full text-xs whitespace-nowrap">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-700">
            <th className={th}>
              <input
                type="checkbox"
                aria-label="모두 고르기"
                checked={chans.length > 0 && checked.length === chans.length}
                onChange={(e) => setChecked(e.target.checked ? chans.map((c) => c.id) : [])}
              />
            </th>
            <th className={th}>Ch</th>
            <th className={th}>소스</th>
            <th className={th}>마이크</th>
            <th className={th}>스탠드</th>
            <th className={th}>포트</th>
            <th className={th}>자리</th>
          </tr>
        </thead>
        <tbody>
          {chans.map((c) => (
            <tr key={c.id} className="border-b border-neutral-100 align-top dark:border-neutral-800">
              <td className="px-1 py-0.5">
                <input type="checkbox" aria-label={`Ch ${c.number} 고르기`} checked={checked.includes(c.id)} onChange={(e) => setChecked((cur) => (e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id)))} />
              </td>
              <td className="px-1 py-0.5 font-semibold">{c.number}</td>
              <td className="px-1 py-0.5">{c.source}</td>
              <td className="px-1 py-0.5">{micName(show, c)}</td>
              <td className="px-1 py-0.5">{resolveStand(show, c)}</td>
              <td className="px-1 py-0.5 whitespace-nowrap">{portText(show, c)}</td>
              <td className="px-1 py-0.5">
                <select
                  className="max-w-20 rounded border border-neutral-300 bg-transparent dark:border-neutral-700"
                  value=""
                  aria-label={`Ch ${c.number} 다른 자리로`}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    if (v === "__new") setPlot((x) => spotFromChannel(moveChannel(x, c.id, null), c, spot.pos && { x: spot.pos.x, y: spot.pos.y + plotUnitOf(x.background) * 5 }).plot);
                    else setPlot((x) => moveChannel(x, c.id, v === "__out" ? null : v));
                  }}
                >
                  <option value="">옮기기…</option>
                  {others.map((s) => (
                    <option key={s.id} value={s.id}>
                      → {s.name || "자리"}
                    </option>
                  ))}
                  <option value="__new">→ 새 자리</option>
                  <option value="__out">자리에서 빼기</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {!chans.length && <p className="py-1 text-xs text-neutral-500">채널이 없습니다. “자리에 없는 채널”을 이 자리 위에 끌어 놓으세요.</p>}
      <div className="mt-2 flex items-center gap-1.5">
        <button
          className={btn}
          disabled={!checked.length || checked.length === chans.length}
          onClick={() => {
            const name = prompt("나눠서 만들 새 자리 이름", chans.find((c) => c.id === checked[0])?.source ?? "");
            if (name === null) return;
            setPlot((x) => splitSpot(x, spotId, checked, name.trim() || "자리").plot);
            setChecked([]);
          }}
        >
          고른 채널로 새 자리 (나누기)
        </button>
      </div>
    </section>
  );
}

function TextPanel({ plot, setPlot, id }: Props & { id: string }) {
  const t = plot.texts.find((x) => x.id === id);
  if (!t) return null;
  return (
    <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="mb-1 font-semibold">글자 메모</div>
      <Draft multiline className={input} value={t.text} onCommit={(v) => setPlot((x) => ({ ...x, texts: x.texts.map((y) => (y.id === id ? { ...y, text: v } : y)) }))} aria-label="메모 내용" />
      <p className="text-xs text-neutral-500">Enter 반영 · Shift+Enter 줄바꿈</p>
    </section>
  );
}

function RectPanel({ plot, setPlot, id }: Props & { id: string }) {
  const r = plot.rects.find((x) => x.id === id);
  if (!r) return null;
  return (
    <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="mb-1 font-semibold">사각형 (라이저·구역)</div>
      <Draft className={input} value={r.label} onCommit={(v) => setPlot((x) => ({ ...x, rects: x.rects.map((y) => (y.id === id ? { ...y, label: v } : y)) }))} aria-label="사각형 이름" placeholder="예: 드럼 라이저 2.4×2.4m" />
      <p className="mt-1 text-xs text-neutral-500">크기 −/+로 크기를 바꿉니다.</p>
    </section>
  );
}

function LinePanel({ plot, setPlot, id }: Props & { id: string }) {
  const l = plot.lines.find((x) => x.id === id);
  if (!l) return null;
  return (
    <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="mb-1 font-semibold">선 (케이블 경로·구역)</div>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" checked={l.dashed} onChange={(e) => setPlot((x) => ({ ...x, lines: x.lines.map((y) => (y.id === id ? { ...y, dashed: e.target.checked } : y)) }))} />
        점선
      </label>
    </section>
  );
}

function BoxPanel({ show, id }: Props & { id: string }) {
  const b = show.stageBoxes.find((x) => x.id === id);
  if (!b) return null;
  return (
    <section className="rounded border border-neutral-200 p-2 dark:border-neutral-700">
      <div className="font-semibold">▣ {b.name}</div>
      <p className="text-xs text-neutral-500">
        {b.inputs}in/{b.outputs}out{b.location ? ` · ${b.location}` : ""} — 쓰는 포트는 패치에서 계산합니다.
      </p>
    </section>
  );
}
