/**
 * 앱 안 도움말 주소. 도움말은 매뉴얼 원본(docs/manual/*.md)에서 빌드 때 만든 정적 파일이다
 * (scripts/manual/build-help.mjs → public/help). 화면의 "사용 매뉴얼" 버튼이 여기로 간다. 여기 적은 id는 원본의 제목 {#id}와 같아야 한다(테스트로 확인).
 */
export const HELP_TOPICS = {
  list: "list",
  inputs: "inputs",
  outputs: "outputs",
  groups: "groups",
  patch: "patch",
  plot: "plot",
  library: "library",
  print: "print",
  console: "console",
  versions: "versions",
  share: "share",
  backup: "backup",
} as const;
export type HelpTopic = keyof typeof HELP_TOPICS;

export const helpHref = (topic: HelpTopic) => `/help/index.html#${HELP_TOPICS[topic]}`;
/** 크루 안내 (크루 화면용, 2쪽) */
export const CREW_HELP_HREF = "/help/crew.html";
