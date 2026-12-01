import { useLocale } from "../../../shared/lib/locale";
import type { ApprovalDecision } from "../../../integrations/harness";
import type { Block } from "../model/session";

export function ApprovalControls({
  block,
  onApproval,
}: {
  block: Block;
  onApproval?: (requestId: number, decision: ApprovalDecision) => void;
}) {
  const { t } = useLocale();
  const approval = block.approval;
  if (!approval || approval.decided || !onApproval) return null;
  const allowAlways = approval.allowAlways !== false;
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <button
        type="button"
        className="shrink-0 whitespace-nowrap rounded-md bg-content px-3 py-1 text-xs text-background-base hover:bg-content/80"
        onClick={() => onApproval(approval.requestId, "allow")}
      >
        {t("transcript.allow")}
      </button>
      {allowAlways ? (
        <button
          type="button"
          className="shrink-0 whitespace-nowrap rounded-md bg-content/10 px-3 py-1 text-xs text-content/70 hover:bg-content/20"
          onClick={() => onApproval(approval.requestId, "always")}
        >
          {t("transcript.allow_always")}
        </button>
      ) : null}
      <button
        type="button"
        className="shrink-0 whitespace-nowrap rounded-md bg-content/10 px-3 py-1 text-xs text-content/70 hover:bg-content/20"
        onClick={() => onApproval(approval.requestId, "deny")}
      >
        {t("transcript.deny")}
      </button>
    </div>
  );
}
