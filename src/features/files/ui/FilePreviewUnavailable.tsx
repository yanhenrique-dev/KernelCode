import { useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { FileTypeIcon } from "./FileTypeIcon";
import { displayPath } from "../../../shared/lib/paths";
import {
  basename,
  openPathWithDefaultApp,
  REMOTE_PATH_PREFIX,
  revealPath,
} from "../../../platform/tauri/fs";
import { copyText } from "../../../platform/tauri/clipboard";
import { Popover } from "../../../shared/ui/Popover";
import {
  ChevronDown,
  Copy,
  File,
  Folder,
  type IconComponent,
} from "../../../shared/ui/icons";

type Props = {
  path: string;
  cwd: string;
};

/**
 * The terminal state for a file the editor cannot render as text: binary
 * data, an oversized file, or invalid UTF-8. The file stays available through
 * the same actions a file manager offers instead of a retry that cannot work.
 */
export function FilePreviewUnavailable({ path, cwd }: Props) {
  const { t } = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const remote = path.startsWith(REMOTE_PATH_PREFIX);

  const open = () => {
    if (remote) return;
    void openPathWithDefaultApp(path).catch(() => undefined);
  };
  const reveal = () => {
    if (remote) return;
    void revealPath(path).catch(() => undefined);
  };
  const copyPath = () => {
    void copyText(path).catch(() => undefined);
  };

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-3 flex justify-center">
          <FileTypeIcon name={basename(path)} isDir={false} size={38} />
        </div>
        <p className="text-[13px] leading-5 text-content/75">
          {t("preview.unsupported.detail")}
        </p>

        {remote ? (
          <>
            <p className="mt-1 truncate font-mono text-[11px] text-content/35">
              {displayPath(path, cwd)}
            </p>
            <p className="mt-2 text-[12px] leading-5 text-content/45">
              {t("preview.unsupported.remote")}
            </p>
            <button
              type="button"
              onClick={copyPath}
              className="mx-auto mt-4 flex h-8 items-center gap-1.5 rounded-lg bg-content/10 px-3 text-[12px] text-content hover:bg-content/15"
            >
              <Copy className="size-3.5" strokeWidth={1.75} />
              {t("menu.file.copy_path")}
            </button>
          </>
        ) : (
          <div className="mt-4 inline-flex h-8 overflow-hidden rounded-lg border border-stroke bg-content/5">
            <button
              type="button"
              onClick={open}
              className="flex items-center gap-1.5 px-3 text-[12px] text-content hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <File className="size-3.5 text-content/55" strokeWidth={1.75} />
              {t("preview.unsupported.open")}
            </button>
            <button
              ref={triggerRef}
              type="button"
              aria-label={t("preview.unsupported.open_options")}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              data-preview-unavailable-trigger=""
              onClick={() => setMenuOpen((value) => !value)}
              className="grid w-8 place-items-center border-l border-stroke text-content/60 hover:bg-content/10 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ChevronDown className="size-3.5" strokeWidth={1.75} />
            </button>
          </div>
        )}
      </div>

      {menuOpen ? (
        <Popover
          anchor={triggerRef}
          side="bottom"
          align="end"
          gap={6}
          width={250}
          role="menu"
          aria-label={t("preview.unsupported.open_options")}
          autoFocus
          onDismiss={() => setMenuOpen(false)}
          ignore="[data-preview-unavailable-trigger]"
          className="p-1"
        >
          <MenuItem
            icon={File}
            label={t("preview.unsupported.open_default")}
            onClick={() => {
              setMenuOpen(false);
              open();
            }}
          />
          <MenuItem
            icon={Folder}
            label={t("preview.unsupported.reveal")}
            onClick={() => {
              setMenuOpen(false);
              reveal();
            }}
          />
          <MenuItem
            icon={Copy}
            label={t("menu.file.copy_path")}
            onClick={() => {
              setMenuOpen(false);
              copyPath();
            }}
          />
        </Popover>
      ) : null}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
}: {
  icon: IconComponent;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-content hover:bg-content/8 focus-visible:outline-2 focus-visible:outline-accent"
    >
      <Icon
        aria-hidden
        className="size-4 shrink-0 text-content/50"
        strokeWidth={1.75}
      />
      <span className="truncate">{label}</span>
    </button>
  );
}
