"use client";

/**
 * 도면 올리기·맞추기 대화상자: 이미지/PDF(쪽 고르기) → 객석 방향(90° 돌리기)·미세 회전·자르기·흐리게.
 * 미리보기는 돌린 결과 그대로(객석이 아래). 변 쪽 버튼을 누르면 그쪽이 객석이 되도록 돌린다.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { AudienceSide, PlotBackground, PlotCrop, Venue } from "@/model/stagePlotSchema";
import { dataUrlBytes, FULL_CROP, plotSpace, rotationOf, turnAudience } from "@/model/stagePlot";
import { isPdf, openPdf, preloadPdf, readImageFile, renderPdfPage, type PlotImage } from "@/lib/plotImage";

type PdfState = { doc: Awaited<ReturnType<typeof openPdf>>; page: number; thumb: PlotImage | null; name: string };

const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}MB` : `${Math.round(n / 1000)}KB`);

/** 90° 돌릴 때 자르기 범위도 함께 */
function turnCrop(c: PlotCrop, dir: 1 | -1): PlotCrop {
  return dir === 1 ? { x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - (c.x + c.w), w: c.h, h: c.w };
}

export default function PlotSetup({
  initial,
  venues,
  defaultVenueName,
  onApply,
  onPickVenue,
  onDeleteVenue,
  onClose,
}: {
  initial: PlotBackground | null;
  venues: Venue[];
  defaultVenueName: string;
  /** venueName: 내 라이브러리에 공연장으로 저장할 이름 (null = 저장 안 함) */
  onApply: (bg: PlotBackground | null, venueName: string | null) => void;
  onPickVenue: (v: Venue) => void;
  onDeleteVenue?: (v: Venue) => void;
  onClose: () => void;
}) {
  const [bg, setBg] = useState<PlotBackground | null>(initial);
  const [pdf, setPdf] = useState<PdfState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveVenue, setSaveVenue] = useState(false);
  const [venueName, setVenueName] = useState(defaultVenueName);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => preloadPdf(), []);
  useEffect(() => () => void pdf?.doc.destroy(), [pdf?.doc]);

  const fromImage = (img: PlotImage, fileName: string, page: number | null): PlotBackground => ({
    image: img.dataUrl,
    width: img.width,
    height: img.height,
    fileName,
    page,
    audience: "bottom",
    fine: 0,
    crop: { ...FULL_CROP },
    dim: 0.35,
  });

  const pick = async (file: File) => {
    setError(null);
    setBusy("도면을 읽는 중…");
    try {
      if (isPdf(file)) {
        const doc = await openPdf(file);
        if (doc.numPages === 1) {
          const img = await renderPdfPage(doc, 1);
          await doc.destroy();
          setBg(fromImage(img, file.name, 1));
          setPdf(null);
        } else {
          setPdf({ doc, page: 1, thumb: await renderPdfPage(doc, 1, 900), name: file.name });
        }
      } else {
        setBg(fromImage(await readImageFile(file), file.name, null));
        setPdf(null);
      }
      if (!venueName.trim()) setVenueName(file.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      setError(`도면을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)} — PNG·JPG·PDF 파일인지 확인하세요.`);
    } finally {
      setBusy(null);
    }
  };

  const showPdfPage = async (n: number) => {
    if (!pdf) return;
    setBusy(`${n}쪽을 그리는 중…`);
    try {
      setPdf({ ...pdf, page: n, thumb: await renderPdfPage(pdf.doc, n, 900) });
    } finally {
      setBusy(null);
    }
  };
  const takePdfPage = async () => {
    if (!pdf) return;
    setBusy("도면을 만드는 중…");
    try {
      setBg(fromImage(await renderPdfPage(pdf.doc, pdf.page), pdf.name, pdf.page));
      setPdf(null);
    } catch (e) {
      setError(`이 쪽을 그리지 못했습니다: ${String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const set = (patch: Partial<PlotBackground>) => setBg((b) => (b ? { ...b, ...patch } : b));
  const turn = (dir: 1 | -1) => bg && set({ audience: turnAudience(bg.audience, dir), crop: turnCrop(bg.crop, dir) });
  /** 미리보기의 한 변을 객석으로: 그 변이 아래로 오게 돌린다 */
  const audienceAt = (side: AudienceSide) => {
    if (!bg) return;
    const steps = { bottom: 0, right: 1, top: 2, left: 3 }[side]; // 시계 방향으로 돌릴 횟수
    let b = bg;
    for (let i = 0; i < steps; i++) b = { ...b, audience: turnAudience(b.audience, 1), crop: turnCrop(b.crop, 1) };
    setBg(b);
  };

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      if (pdf) setPdf(null);
      else onClose();
    }
  };

  const btn = "rounded border border-neutral-300 px-3 py-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800";
  const primary = "rounded border border-blue-600 bg-blue-600 px-3 py-1.5 font-medium text-white disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50" onKeyDown={onKey}>
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="도면 올리기·맞추기"
        className="absolute inset-x-0 bottom-0 max-h-[95vh] overflow-auto rounded-t-2xl bg-white p-4 text-sm shadow-2xl sm:inset-x-auto sm:top-6 sm:bottom-auto sm:left-1/2 sm:w-[920px] sm:max-w-[96vw] sm:-translate-x-1/2 sm:rounded-2xl dark:bg-neutral-900"
      >
        <div className="mb-3 flex items-center gap-2">
          <h2 className="mr-auto text-base font-semibold">도면 올리기·맞추기</h2>
          <button className={btn} onClick={onClose}>
            닫기 <kbd>Esc</kbd>
          </button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void pick(f);
            }}
          />
          <button className={primary} onClick={() => fileRef.current?.click()} disabled={!!busy} autoFocus>
            {bg ? "다른 도면 올리기…" : "도면 파일 고르기… (PNG·JPG·PDF)"}
          </button>
          <button className={btn} onClick={() => onApply(null, null)} disabled={!!busy} title="도면 없이 사각형 무대 위에 배치">
            빈 무대로
          </button>
          {busy && <span className="text-neutral-500">{busy}</span>}
        </div>
        {error && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}

        {venues.length > 0 && !pdf && (
          <div className="mb-3">
            <div className="mb-1 text-xs text-neutral-500">내 공연장에서 고르기 (도면·돌리기·자르기·스테이지박스 기본 위치)</div>
            <div className="flex flex-wrap gap-1.5">
              {venues.map((v) => (
                <span key={v.id} className="inline-flex items-center rounded border border-neutral-300 dark:border-neutral-700">
                  <button className="px-2.5 py-1 hover:bg-neutral-100 dark:hover:bg-neutral-800" onClick={() => onPickVenue(v)}>
                    {v.name}
                    <span className="ml-1 text-xs text-neutral-500">{v.background ? `도면${v.background.page ? ` ${v.background.page}쪽` : ""}` : "빈 무대"} · 박스 {v.boxes.length}</span>
                  </button>
                  {onDeleteVenue && (
                    <button
                      className="border-l border-neutral-300 px-1.5 py-1 text-neutral-500 hover:text-red-600 dark:border-neutral-700"
                      aria-label={`${v.name} 공연장 지우기`}
                      onClick={() => confirm(`공연장 “${v.name}”을(를) 내 라이브러리에서 지울까요? 이미 만든 Show의 배치도는 그대로입니다.`) && onDeleteVenue(v)}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {pdf && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{pdf.name}</span>
              <span className="text-neutral-500">{pdf.doc.numPages}쪽 — 쓸 쪽을 고르세요</span>
              <button className={btn} disabled={pdf.page <= 1 || !!busy} onClick={() => void showPdfPage(pdf.page - 1)}>
                ◀ 이전
              </button>
              <select className="rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700" value={pdf.page} onChange={(e) => void showPdfPage(Number(e.target.value))} aria-label="PDF 쪽">
                {Array.from({ length: pdf.doc.numPages }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}쪽
                  </option>
                ))}
              </select>
              <button className={btn} disabled={pdf.page >= pdf.doc.numPages || !!busy} onClick={() => void showPdfPage(pdf.page + 1)}>
                다음 ▶
              </button>
              <button className={primary} disabled={!!busy} onClick={() => void takePdfPage()}>
                이 쪽 쓰기
              </button>
            </div>
            {pdf.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pdf.thumb.dataUrl} alt={`${pdf.page}쪽 미리보기`} className="mx-auto max-h-[60vh] border border-neutral-300" />
            )}
          </div>
        )}

        {bg && !pdf && <Adjust bg={bg} set={set} turn={turn} audienceAt={audienceAt} />}

        {!pdf && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={saveVenue} onChange={(e) => setSaveVenue(e.target.checked)} />
              내 라이브러리에 공연장으로 저장
            </label>
            {saveVenue && (
              <input
                className="w-56 rounded border border-neutral-300 bg-transparent px-2 py-1 dark:border-neutral-700"
                value={venueName}
                onChange={(e) => setVenueName(e.target.value)}
                placeholder="공연장 이름"
                aria-label="공연장 이름"
              />
            )}
            <span className="text-xs text-neutral-500">{saveVenue ? "도면·돌리기·자르기와 지금 놓은 스테이지박스 위치를 함께 저장합니다." : ""}</span>
            <span className="ml-auto" />
            <button className={btn} onClick={onClose}>
              취소
            </button>
            <button className={primary} disabled={!bg || !!busy || (saveVenue && !venueName.trim())} onClick={() => bg && onApply(bg, saveVenue ? venueName.trim() : null)}>
              적용
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** 돌리기·자르기·흐리게 */
function Adjust({
  bg,
  set,
  turn,
  audienceAt,
}: {
  bg: PlotBackground;
  set: (p: Partial<PlotBackground>) => void;
  turn: (dir: 1 | -1) => void;
  audienceAt: (side: AudienceSide) => void;
}) {
  const space = plotSpace(bg);
  const rot = rotationOf(bg);
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const crop = bg.crop;
  const cropPx = useMemo(
    () => (drag ? { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) } : { x: crop.x * space.w, y: crop.y * space.h, w: crop.w * space.w, h: crop.h * space.h }),
    [drag, crop, space.w, space.h],
  );
  const toSpace = (e: { clientX: number; clientY: number }) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.min(space.w, Math.max(0, p.x)), y: Math.min(space.h, Math.max(0, p.y)) };
  };
  const down = (e: RPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toSpace(e);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const p = toSpace(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const up = () => {
    if (!drag) return;
    const r = cropPx;
    setDrag(null);
    // 너무 작으면(그냥 누름) 무시
    if (r.w < space.w * 0.05 || r.h < space.h * 0.05) return;
    set({ crop: { x: r.x / space.w, y: r.y / space.h, w: r.w / space.w, h: r.h / space.h } });
  };
  const full = crop.x === 0 && crop.y === 0 && crop.w === 1 && crop.h === 1;
  const sideBtn = "rounded bg-white/90 px-2 py-0.5 text-xs font-medium shadow ring-1 ring-neutral-300 hover:bg-blue-50 dark:bg-neutral-800/90 dark:ring-neutral-600";
  const btn = "rounded border border-neutral-300 px-2.5 py-1 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";
  const m = Math.max(space.w, space.h) * 0.01;

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_250px]">
      <div className="relative bg-neutral-100 px-9 py-8 dark:bg-neutral-800">
        {(["top", "left", "right"] as const).map((side) => (
          <button
            key={side}
            className={`${sideBtn} absolute ${side === "top" ? "top-1 left-1/2 -translate-x-1/2" : side === "left" ? "top-1/2 left-0 -translate-y-1/2 [writing-mode:vertical-rl]" : "top-1/2 right-0 -translate-y-1/2 [writing-mode:vertical-rl]"}`}
            onClick={() => audienceAt(side)}
            title="이쪽이 객석이면 누르세요 — 객석이 아래로 오게 돌립니다"
          >
            객석이 이쪽
          </button>
        ))}
        <svg
          ref={svgRef}
          viewBox={`${-m} ${-m} ${space.w + m * 2} ${space.h + m * 2}`}
          className="mx-auto block max-h-[52vh] w-full touch-none select-none"
          style={{ cursor: "crosshair" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => setDrag(null)}
          aria-label="도면 미리보기 — 끌어서 쓸 부분을 고르기"
        >
          <rect x={0} y={0} width={space.w} height={space.h} fill="#fff" />
          <g transform={`translate(${space.w / 2} ${space.h / 2}) rotate(${rot}) translate(${-bg.width / 2} ${-bg.height / 2})`}>
            <image href={bg.image} width={bg.width} height={bg.height} preserveAspectRatio="none" />
          </g>
          <rect x={0} y={0} width={space.w} height={space.h} fill="#fff" opacity={bg.dim} />
          {/* 잘라 낼 부분은 어둡게 */}
          <path
            d={`M0 0H${space.w}V${space.h}H0Z M${cropPx.x} ${cropPx.y}V${cropPx.y + cropPx.h}H${cropPx.x + cropPx.w}V${cropPx.y}Z`}
            fill="rgb(0 0 0 / 0.45)"
            fillRule="evenodd"
            pointerEvents="none"
          />
          <rect x={cropPx.x} y={cropPx.y} width={cropPx.w} height={cropPx.h} fill="none" stroke="#2563eb" strokeWidth={m * 0.5} pointerEvents="none" />
        </svg>
        <div className="absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">▼ 객석 (아래)</div>
      </div>

      <div className="space-y-3">
        <div>
          <div className="mb-1 font-medium">방향</div>
          <p className="mb-1.5 text-xs text-neutral-500">미리보기의 변 쪽 “객석이 이쪽”을 누르거나 90°씩 돌려, 객석이 아래에 오게 맞추세요.</p>
          <div className="flex gap-1.5">
            <button className={btn} onClick={() => turn(-1)} aria-label="반시계 방향으로 90° 돌리기">
              ⟲ 90°
            </button>
            <button className={btn} onClick={() => turn(1)} aria-label="시계 방향으로 90° 돌리기">
              ⟳ 90°
            </button>
          </div>
        </div>
        <label className="block">
          <span className="mb-1 flex justify-between font-medium">
            미세 회전 <span className="font-normal text-neutral-500">{bg.fine.toFixed(1)}°</span>
          </span>
          <input type="range" min={-10} max={10} step={0.25} value={bg.fine} onChange={(e) => set({ fine: Number(e.target.value) })} className="w-full" aria-label="미세 회전" />
          <span className="flex gap-1 text-xs">
            {[-0.5, 0.5].map((d) => (
              <button key={d} className="rounded border border-neutral-300 px-1.5 dark:border-neutral-700" onClick={() => set({ fine: Math.max(-10, Math.min(10, bg.fine + d)) })}>
                {d > 0 ? "+" : ""}
                {d}°
              </button>
            ))}
            <button className="rounded border border-neutral-300 px-1.5 dark:border-neutral-700" onClick={() => set({ fine: 0 })}>
              0°
            </button>
          </span>
        </label>
        <div>
          <div className="mb-1 font-medium">자르기</div>
          <p className="mb-1.5 text-xs text-neutral-500">미리보기에서 끌어 쓸 부분을 고르세요.</p>
          <button className={btn} disabled={full} onClick={() => set({ crop: { ...FULL_CROP } })}>
            자르기 없애기
          </button>
        </div>
        <label className="block">
          <span className="mb-1 flex justify-between font-medium">
            흐리게 <span className="font-normal text-neutral-500">{Math.round(bg.dim * 100)}%</span>
          </span>
          <input type="range" min={0} max={0.85} step={0.05} value={bg.dim} onChange={(e) => set({ dim: Number(e.target.value) })} className="w-full" aria-label="흐리게" />
        </label>
        <p className="text-xs text-neutral-500">
          {bg.fileName}
          {bg.page ? ` · ${bg.page}쪽` : ""} · 저장 {bg.width}×{bg.height}px · {kb(dataUrlBytes(bg.image))}
        </p>
      </div>
    </div>
  );
}
