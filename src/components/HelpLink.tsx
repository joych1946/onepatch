/** 화면마다 두는 "?" — 그 화면의 도움말(매뉴얼 해당 부분)을 같은 탭에서 연다. 오프라인에서도 열린다(서비스 워커). */
import { helpHref, type HelpTopic } from "@/lib/help";

export default function HelpLink({ topic, className = "" }: { topic: HelpTopic; className?: string }) {
  return (
    <a
      href={helpHref(topic)}
      title="도움말 — 이 화면 설명"
      aria-label="도움말"
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-neutral-300 text-sm font-semibold text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800 ${className}`}
    >
      ?
    </a>
  );
}
