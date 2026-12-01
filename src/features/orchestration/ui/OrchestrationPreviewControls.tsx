import { useLayoutEffect, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { resizeComposer } from "../../sessions/model/composerResize";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { Popover } from "../../../shared/ui/Popover";
import { CircleHelp } from "../../../shared/ui/icons";

export function WorkerHelp() {
  const { t } = useLocale();
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        ref={anchor}
        aria-label={t("orch.workers_what")}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className="grid size-4 shrink-0 place-items-center rounded-full text-content/35 hover:text-content/70"
      >
        <CircleHelp className="size-3.5" strokeWidth={1.75} aria-hidden />
      </button>
      <Popover
        open={hovered || open}
        anchor={anchor}
        side="top"
        align="start"
        width={250}
        onDismiss={() => setOpen(false)}
        className={`px-2.5 py-2 ${open ? "" : "pointer-events-none"}`}
      >
        <div className="text-[12px] leading-4 text-content">
          {t("orch.workers_tooltip")}
        </div>
        <div className="mt-1 text-[11px] leading-4 text-content/50">
          {t("orch.workers_body")}
        </div>
      </Popover>
    </>
  );
}

export function InstructionsField({
  label,
  value,
  className,
  onChange,
}: {
  label: string;
  value: string;
  className: string;
  onChange(value: string): void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const lockOverscroll = useLockOverscroll<HTMLTextAreaElement>();
  // The same growth the composer uses: fit the text, stop at `max-h-40` and
  // scroll from there. The value is controlled, so one layout effect covers
  // typing and edits that arrive from the lead alike.
  useLayoutEffect(() => {
    if (ref.current) resizeComposer(ref.current);
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        lockOverscroll(el);
      }}
      rows={1}
      aria-label={label}
      className={`${className} max-h-40 resize-none overscroll-none`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
