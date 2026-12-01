import type { ReactNode } from "react";
import { Folder, RotateCcw } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { displayPath } from "../../../shared/lib/paths";
import {
  copyBinaryFilePath,
  isRemoteBinaryPath,
  openBinaryFileExternally,
  revealBinaryFile,
} from "./BinaryFileViewActions";

/** The card shown when media cannot be read or played. */
export function BinaryFileViewCard({
  path,
  cwd,
  title,
  detail,
  icon,
  onRetry,
  offerOpen = false,
}: {
  path: string;
  cwd: string;
  title: string;
  detail: string;
  icon: ReactNode;
  onRetry?: () => void;
  offerOpen?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="grid h-full place-items-center p-6">
      <div className="max-w-md text-center">
        {icon}
        <p className="text-[13px] text-content">{title}</p>
        <p className="mt-1 text-[12px] leading-5 text-content/50">{detail}</p>
        <p className="mt-1 truncate font-mono text-[11px] text-content/35">
          {displayPath(path, cwd)}
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          {onRetry ? (
            <CardButton onClick={onRetry}>
              <RotateCcw className="size-3" strokeWidth={1.75} />
              {t("queue.retry")}
            </CardButton>
          ) : null}
          {offerOpen && !isRemoteBinaryPath(path) ? (
            <CardButton onClick={() => openBinaryFileExternally(path)}>
              {t("preview.card.open_external")}
            </CardButton>
          ) : null}
          <CardButton onClick={() => revealBinaryFile(path)}>
            <Folder className="size-3" strokeWidth={1.75} />
            {t("preview.card.reveal")}
          </CardButton>
          <CardButton onClick={() => copyBinaryFilePath(path)}>
            {t("menu.file.copy_path")}
          </CardButton>
        </div>
      </div>
    </div>
  );
}

function CardButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-md bg-content/10 px-2.5 text-[12px] text-content hover:bg-content/15"
    >
      {children}
    </button>
  );
}
