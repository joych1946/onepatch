/**
 * 샘플: 5인조 밴드 (드럼, 베이스, 기타+보컬, 키보드+보컬, 메인 보컬) — 26채널, 오류 검사 경고 0개
 * CL5 + Rio3224(하수) + Rio1608(상수, 키보드 쪽 서브스네이크) 기준.
 */
import { newId } from "@/model/factory";
import {
  SCHEMA_VERSION,
  type BusKind,
  type BusPurpose,
  type Color,
  type InputChannel,
  type Microphone,
  type OutputBus,
  type PortRef,
  type Show,
} from "@/model/schema";

const SR = "box-rio3224";
const SL = "box-rio1608";
const sr = (port: number): PortRef => ({ kind: "stagebox", stageBoxId: SR, port });
const sl = (port: number): PortRef => ({ kind: "stagebox", stageBoxId: SL, port });
const local = (port: number): PortRef => ({ kind: "local", port });

const mic = (
  id: string,
  model: string,
  type: Microphone["type"],
  needsPhantom: boolean,
  defaultStand: string,
): Microphone => ({ id, model, type, needsPhantom, defaultStand });

const microphones: Microphone[] = [
  mic("mic-beta91a", "Shure Beta 91A", "condenser", true, ""),
  mic("mic-beta52a", "Shure Beta 52A", "dynamic", false, "숏T"),
  mic("mic-sm57", "Shure SM57", "dynamic", false, "숏T"),
  mic("mic-sm58", "Shure SM58", "dynamic", false, "롱T"),
  mic("mic-sm81", "Shure SM81", "condenser", true, "숏T"),
  mic("mic-e604", "Sennheiser e604", "dynamic", false, "클램프"),
  mic("mic-e906", "Sennheiser e906", "dynamic", false, ""),
  mic("mic-md421", "Sennheiser MD421", "dynamic", false, "숏T"),
  mic("mic-km184", "Neumann KM184", "condenser", true, "롱T"),
  mic("mic-j48", "Radial J48", "di", true, ""),
  mic("mic-prod2", "Radial ProD2", "di", false, ""),
  mic("mic-ulxd-b58", "Shure ULXD2/B58", "wireless", false, ""),
];

const DCA = { drums: "dca-1", bass: "dca-2", gtr: "dca-3", keys: "dca-4", vox: "dca-5" };
const MG = { band: "mg-1", vox: "mg-2", mc: "mg-3" };

type Row = [
  number: number,
  source: string,
  shortName: string,
  performer: string,
  micId: string | null,
  port: PortRef,
  color: Color,
  dca: string,
  mute: string,
  opts?: Partial<InputChannel>,
];

const rows: Row[] = [
  [1, "Kick In", "Kick In", "Drums", "mic-beta91a", sr(1), "red", DCA.drums, MG.band],
  [2, "Kick Out", "Kick Out", "Drums", "mic-beta52a", sr(2), "red", DCA.drums, MG.band],
  [3, "Snare Top", "SN Top", "Drums", "mic-sm57", sr(3), "red", DCA.drums, MG.band],
  [4, "Snare Bottom", "SN Btm", "Drums", "mic-sm57", sr(4), "red", DCA.drums, MG.band, { notes: "위상 반전" }],
  [5, "Hi-Hat", "HH", "Drums", "mic-sm81", sr(5), "red", DCA.drums, MG.band],
  [6, "Rack Tom", "Tom 1", "Drums", "mic-e604", sr(6), "red", DCA.drums, MG.band],
  [7, "Floor Tom 1", "FTom 1", "Drums", "mic-e604", sr(7), "red", DCA.drums, MG.band],
  [8, "Floor Tom 2", "FTom 2", "Drums", "mic-e604", sr(8), "red", DCA.drums, MG.band],
  [9, "Overhead L", "OH L", "Drums", "mic-km184", sr(9), "red", DCA.drums, MG.band, { stereoLinkNext: true }],
  [10, "Overhead R", "OH R", "Drums", "mic-km184", sr(10), "red", DCA.drums, MG.band],
  [11, "Bass DI", "Bass DI", "Bass", "mic-j48", sr(11), "orange", DCA.bass, MG.band, { notes: "앰프 스루 DI" }],
  [12, "Bass Amp", "Bass Mic", "Bass", "mic-md421", sr(12), "orange", DCA.bass, MG.band],
  [13, "Electric Guitar", "E.Gtr", "Gt./Vo.", "mic-sm57", sr(13), "yellow", DCA.gtr, MG.band, { stand: "", notes: "앰프 그릴에 걸기" }],
  [14, "Electric Guitar 2", "E.Gtr 2", "Gt./Vo.", "mic-e906", sr(14), "yellow", DCA.gtr, MG.band],
  [15, "Acoustic Guitar DI", "Ac.Gtr", "Gt./Vo.", "mic-j48", sr(15), "yellow", DCA.gtr, MG.band],
  [16, "Acoustic Guitar Mic", "AcGtrMic", "Gt./Vo.", "mic-sm81", sr(16), "yellow", DCA.gtr, MG.band],
  // 스테레오 링크는 홀수 채널에서 시작 (콘솔 대부분의 제약)
  [17, "Keys 1 L", "Keys L", "Keys/Vo.", "mic-prod2", sl(1), "green", DCA.keys, MG.band, { stereoLinkNext: true }],
  [18, "Keys 1 R", "Keys R", "Keys/Vo.", "mic-prod2", sl(2), "green", DCA.keys, MG.band],
  [19, "Synth L", "Syn L", "Keys/Vo.", "mic-prod2", sl(3), "green", DCA.keys, MG.band, { stereoLinkNext: true }],
  [20, "Synth R", "Syn R", "Keys/Vo.", "mic-prod2", sl(4), "green", DCA.keys, MG.band],
  [21, "Lead Vocal", "Lead Vo", "Vocal", "mic-ulxd-b58", sr(17), "cyan", DCA.vox, MG.vox, { notes: "무선 1 / 스페어 무선 2" }],
  [22, "Guitar Vocal", "Gt Vo", "Gt./Vo.", "mic-sm58", sr(18), "cyan", DCA.vox, MG.vox],
  [23, "Keys Vocal", "Keys Vo", "Keys/Vo.", "mic-sm58", sl(5), "cyan", DCA.vox, MG.vox],
  [24, "Bass Chorus", "Bass Vo", "Bass", "mic-sm58", sr(19), "cyan", DCA.vox, MG.vox],
  [25, "MC", "MC", "MC", "mic-ulxd-b58", sr(20), "blue", DCA.vox, MG.mc, { notes: "무선 3" }],
  [26, "Talkback", "TB", "FOH", "mic-sm58", local(1), "white", "", "", { stand: "데스크 스탠드" }],
];

const inputs: InputChannel[] = rows.map(
  ([number, source, shortName, performer, micId, port, color, dca, mute, opts]) => ({
    id: `ch-${number}`,
    number,
    source,
    shortName,
    performer,
    mic: micId ? { kind: "library", microphoneId: micId } : null,
    stand: null,
    phantom: null,
    port,
    stereoLinkNext: false,
    color,
    dcaIds: dca ? [dca] : [],
    muteGroupIds: mute ? [mute] : [],
    notes: "",
    ...opts,
  }),
);

const bus = (
  kind: BusKind,
  number: number,
  name: string,
  purpose: BusPurpose,
  width: OutputBus["width"],
  tap: OutputBus["tap"],
  ports: PortRef[],
  notes = "",
): OutputBus => ({
  id: `bus-${kind}-${number}`,
  kind,
  number,
  name,
  purpose,
  width,
  tap,
  ports,
  sources: kind === "matrix" ? ["bus-main-1"] : [],
  notes,
});

const outputs: OutputBus[] = [
  bus("aux", 1, "Vo Wedge", "wedge", "mono", "pre", [sr(1)], "웨지 2통 데이지체인"),
  bus("aux", 2, "Gt Wedge", "wedge", "mono", "pre", [sr(2)]),
  bus("aux", 3, "Bs Wedge", "wedge", "mono", "pre", [sr(3)]),
  bus("aux", 4, "Ky Wedge", "wedge", "mono", "pre", [sl(1)]),
  bus("aux", 5, "Drum IEM", "iem", "stereo", "pre", [sr(5), sr(6)], "유선 IEM"),
  bus("aux", 6, "Vo IEM", "iem", "stereo", "pre", [sr(7), sr(8)], "PSM1000 ch.1"),
  bus("aux", 7, "SideFill", "sidefill", "stereo", "pre", [sr(9), sr(10)]),
  bus("aux", 8, "FX1 Rev", "fx", "stereo", "post", [], "내부 이펙트"),
  bus("aux", 9, "FX2 Dly", "fx", "stereo", "post", [], "내부 이펙트, 탭 템포"),
  bus("matrix", 1, "Frt Fill", "frontfill", "mono", "post", [sr(11)]),
  bus("matrix", 2, "Delay", "delay", "stereo", "post", [sr(12), sr(13)], "딜레이 타워 18m"),
  bus("matrix", 3, "Rec", "record", "stereo", "post", [local(1), local(2)]),
  bus("main", 1, "Main LR", "pa", "stereo", "post", [sr(15), sr(16)], "Lake 프로세서로"),
];

export function createSampleShow(): Show {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    title: "샘플 — 5인조 밴드 단독 공연",
    date: "2026-12-24",
    venue: "OO아트홀 대극장",
    author: "FOH",
    version: "v1",
    notes: "샘플 데이터입니다. 리허설 15:00, 공연 19:30.",
    createdAt: now,
    updatedAt: now,
    stageBoxes: [
      { id: SR, name: "Rio3224", inputs: 32, outputs: 16, location: "무대 하수(SR)" },
      { id: SL, name: "Rio1608", inputs: 16, outputs: 8, location: "무대 상수(SL) 키보드 옆" },
    ],
    microphones,
    dcas: [
      { id: DCA.drums, number: 1, name: "Drums" },
      { id: DCA.bass, number: 2, name: "Bass" },
      { id: DCA.gtr, number: 3, name: "Gtr" },
      { id: DCA.keys, number: 4, name: "Keys" },
      { id: DCA.vox, number: 5, name: "Vox" },
    ],
    muteGroups: [
      { id: MG.band, number: 1, name: "Band" },
      { id: MG.vox, number: 2, name: "Vox" },
      { id: MG.mc, number: 3, name: "MC" },
    ],
    inputs,
    outputs,
  };
}
