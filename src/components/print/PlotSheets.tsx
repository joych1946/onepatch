"use client";

/**
 * 배치도 출력물: A4 가로 또는 A3 가로. 머리말(공연 정보·버전) + 도면 위 배치(방향 표기 포함) + 아래 범례 표.
 * 도면은 쪽 안에 비율을 지켜 맞추므로 잘리지 않는다. 범례가 길면 첫 쪽에 들어가는 만큼만 두고 다음 쪽으로 넘긴다.
 * 범례 행은 한 줄 고정 높이라 행 높이를 잴 필요가 없다.
 */
import type { Show } from "@/model/schema";
import type { PlotView } from "@/model/stagePlotSchema";
import PlotSvg from "../plot/PlotSvg";
import { MARGIN_MM, PageFooter, PageHeader } from "./Paged";

export type PlotPaper = "a4" | "a3";
export const PLOT_PAPER: Record<PlotPaper, { w: number; h: number; name: string; page: string }> = {
  a4: { w: 297, h: 210, name: "A4 가로", page: "landscape" },
  a3: { w: 420, h: 297, name: "A3 가로", page: "a3landscape" },
};

const HEADER_MM = 17;
const FOOTER_MM = 6;
const ROW_MM = 5;
const HEAD_MM = 5.5;
const GAP_MM = 3;
/** 첫 쪽에서 범례가 차지할 수 있는 비율 (나머지는 도면) */
const LEGEND_SHARE = 0.3;

const chunk = <T,>(list: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};

function Legend({ rows, fontPt }: { rows: PlotView["legend"]; fontPt: number }) {
  return (
    <table className="report plotlegend" style={{ fontSize: `${fontPt}pt`, tableLayout: "fixed" }}>
      <colgroup>
        <col style={{ width: "17%" }} />
        <col style={{ width: "14%" }} />
        <col style={{ width: "22%" }} />
        <col style={{ width: "47%" }} />
      </colgroup>
      <thead>
        <tr style={{ height: `${HEAD_MM}mm` }}>
          <th>자리</th>
          <th>Ch</th>
          <th>포트</th>
          <th>소스</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} style={{ height: `${ROW_MM}mm` }}>
            <td className="first font-semibold">{r.name}</td>
            <td>{r.ch}</td>
            <td>{r.ports}</td>
            <td>{r.sources}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function PlotSheets({
  show,
  view,
  paper,
  printedAt,
  note,
  extra,
}: {
  show: Show;
  view: PlotView;
  paper: PlotPaper;
  printedAt: string;
  note?: string;
  extra?: string;
}) {
  const P = PLOT_PAPER[paper];
  const avail = P.h - 2 * MARGIN_MM - HEADER_MM - FOOTER_MM;
  const firstRows = Math.max(0, Math.floor((avail * LEGEND_SHARE - HEAD_MM) / ROW_MM));
  const legend = view.legend;
  const onFirst = legend.slice(0, firstRows);
  const restPages = chunk(legend.slice(firstRows), Math.floor((avail - HEAD_MM) / ROW_MM));
  const legendMm = onFirst.length ? HEAD_MM + onFirst.length * ROW_MM + GAP_MM : 0;
  const plotMm = avail - legendMm;
  const pages = 1 + restPages.length;
  const fontPt = paper === "a3" ? 9 : 8;
  const sheet = (i: number, body: React.ReactNode) => (
    <div key={i} className={`sheet sheet-${P.page}`} style={{ width: `${P.w}mm`, height: `${P.h}mm`, padding: `${MARGIN_MM}mm` }}>
      <PageHeader show={show} docName="배치도" extra={extra} note={note} />
      {body}
      <PageFooter page={i + 1} pages={pages} printedAt={printedAt} />
    </div>
  );
  return (
    <>
      {sheet(
        0,
        <>
          <PlotSvg view={view} className="block w-full" style={{ height: `${plotMm}mm` }} />
          {onFirst.length > 0 && (
            <div style={{ marginTop: `${GAP_MM}mm` }}>
              <Legend rows={onFirst} fontPt={fontPt} />
            </div>
          )}
          {!legend.length && <p className="text-[8pt] text-neutral-600">도면 위에 놓은 자리가 없습니다.</p>}
        </>,
      )}
      {restPages.map((rows, i) => sheet(i + 1, <Legend rows={rows} fontPt={fontPt} />))}
    </>
  );
}
