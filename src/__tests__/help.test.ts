/** 앱 안 도움말: "사용 매뉴얼" 버튼이 가리키는 곳이 매뉴얼 원본에 있는지, 매뉴얼이 모든 탭·출력물을 다루는지 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CREW_HELP_HREF, HELP_TOPICS, helpHref } from "@/lib/help";

const DIR = join(__dirname, "../../docs/manual");
const manual = readFileSync(join(DIR, "manual.md"), "utf8");
const crew = readFileSync(join(DIR, "crew.md"), "utf8");
const anchors = (md: string) => [...md.matchAll(/^#{1,3} .*\{#([\w-]+)\}\s*$/gm)].map((m) => m[1]);

describe("도움말 링크", () => {
  it("화면마다 붙인 ? 의 id가 매뉴얼 제목에 있다", () => {
    const ids = new Set(anchors(manual));
    for (const id of Object.values(HELP_TOPICS)) expect(ids, `#${id}`).toContain(id);
    expect(helpHref("plot")).toBe("/help/index.html#plot");
    expect(CREW_HELP_HREF).toBe("/help/crew.html");
  });

  it("매뉴얼 안 링크(#id)가 모두 있는 제목을 가리킨다", () => {
    for (const md of [manual, crew]) {
      const ids = new Set(anchors(md));
      for (const m of md.matchAll(/\]\(#([\w-]+)\)/g)) expect(ids, `#${m[1]}`).toContain(m[1]);
    }
  });

  it("제목 id가 겹치지 않는다", () => {
    for (const md of [manual, crew]) {
      const list = anchors(md);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("그림 파일이 모두 있다", () => {
    for (const md of [manual, crew])
      for (const m of md.matchAll(/^!\[[^\]]*\]\(([^)]+)\)/gm)) expect(existsSync(join(DIR, m[1])), m[1]).toBe(true);
  });
});

describe("매뉴얼이 다루는 범위", () => {
  it("Show 화면의 모든 탭이 나온다", () => {
    for (const tab of ["인풋", "아웃풋", "DCA·뮤트", "패치", "배치도"]) expect(manual).toContain(`**${tab}**`);
  });

  it("인쇄 출력물 10가지가 모두 나온다", () => {
    const docs = ["인풋리스트", "아웃풋 리스트", "패치 시트", "배치도", "48V 체크리스트", "장비 집계표", "콘솔 스트립 라벨", "멀티케이블 라벨", "콘솔 할 일", "변경분"];
    const table = manual.slice(manual.indexOf("{#print}"));
    for (const d of docs) expect(table).toContain(`| ${d}`);
  });

  it("판 정보(판 번호·날짜)와 앱 주소가 있다", () => {
    for (const md of [manual, crew]) {
      expect(md).toMatch(/^edition: \d+판$/m);
      expect(md).toMatch(/^date: \d{4}-\d{2}-\d{2}$/m);
      expect(md).toContain("app: https://onepatch-pi.vercel.app");
    }
  });
});
