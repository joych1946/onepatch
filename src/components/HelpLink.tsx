/** 화면마다 두는 "사용 매뉴얼" — 그 화면의 설명(매뉴얼 해당 부분)을 같은 탭에서 연다. 오프라인에서도 열린다(서비스 워커). */
import { helpHref, type HelpTopic } from "@/lib/help";

export default function HelpLink({ topic, className = "" }: { topic: HelpTopic; className?: string }) {
  return (
    <a
      href={helpHref(topic)}
      title="이 화면의 사용 매뉴얼 (오프라인에서도 열림)"
      className={`inline-flex shrink-0 items-center rounded border border-neutral-300 px-3 py-1.5 text-sm font-normal whitespace-nowrap hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 ${className}`}
    >
      사용 매뉴얼
    </a>
  );
}
