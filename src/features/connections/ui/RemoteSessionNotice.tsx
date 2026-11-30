import { useLocale } from "../../../shared/lib/locale";
import type { RemoteSessionNoticeState } from "../model/remoteSessionProjection";

export function RemoteSessionNotice({
  notice,
  online,
}: {
  notice: RemoteSessionNoticeState;
  online: boolean;
}) {
  const { t } = useLocale();
  return (
    <div
      role={notice.alert ? "alert" : "status"}
      className="flex shrink-0 items-center gap-3 border-b border-stroke px-4 py-2 text-[12px] text-content/65"
    >
      <span className="min-w-0 flex-1 truncate" title={notice.detail}>
        {notice.text}
        {notice.detail ? (
          <span className="text-content/40"> {notice.detail}</span>
        ) : null}
      </span>
      {notice.action ? (
        <button
          type="button"
          disabled={!online && notice.action.label !== t("notice.dismiss")}
          className="shrink-0 rounded-md px-2 py-1 text-content/70 hover:bg-content/8 hover:text-content disabled:opacity-40"
          onClick={notice.action.run}
        >
          {notice.action.label}
        </button>
      ) : null}
    </div>
  );
}
