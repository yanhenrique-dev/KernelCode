import { ChevronRight } from "../../../shared/ui/icons";
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from "react";
import { isHarnessAvailable } from "../../../integrations/harness/core/availability";
import { Popover } from "../../../shared/ui/Popover";
import { HARNESS_TITLE } from "../model/session";
import { modelsFor } from "../model/models";
import { HarnessIcon } from "./HarnessIcon";
import type { SecondOpinionPickerState } from "./SecondOpinionPicker";

const MENU_WIDTH = 240;
/** Neither menu is inside the other, so a click in one is not a click away. */
const SELF = "[data-provider-target]";

export function SecondOpinionProviderMenu({
  picker,
  anchor,
  dismiss,
  showSubmenu,
  onMenuKey,
  setActiveRow,
}: {
  picker: SecondOpinionPickerState;
  anchor: RefObject<HTMLButtonElement | null>;
  dismiss: (restoreFocus: boolean) => void;
  showSubmenu: boolean;
  onMenuKey: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  setActiveRow: (row: HTMLButtonElement | null) => void;
}) {
  const {
    targets,
    probed,
    active,
    setActive,
    setMenuLevel,
    descriptionText,
    disabledTitleText,
    menuLabelText,
  } = picker;

  return (
    <Popover
      anchor={anchor}
      side="top"
      align="center"
      width={MENU_WIDTH}
      autoFocus
      ignore={SELF}
      onDismiss={(reason) => dismiss(reason === "escape")}
      role="menu"
      tabIndex={-1}
      aria-label={menuLabelText}
      onKeyDown={onMenuKey}
      data-provider-target
      className="p-1 font-sans"
    >
      <div className="px-1.5 pb-2 pt-1.5">
        <p className="text-[11px] leading-3 text-content/50 text-balance">
          {descriptionText}
        </p>
      </div>
      <div className="mx-1 mb-1 h-px bg-content/10" />
      {targets.length === 0 ? (
        <div className="px-2.5 py-2 text-[12px] leading-4 text-content/50">
          {disabledTitleText}
        </div>
      ) : (
        targets.map((harness, index) => {
          const highlighted = index === active;
          const available = isHarnessAvailable(harness);
          return (
            <button
              key={harness}
              ref={highlighted ? setActiveRow : undefined}
              data-provider-index={index}
              type="button"
              role="menuitem"
              aria-haspopup={modelsFor(harness).length > 0 ? "menu" : undefined}
              aria-expanded={highlighted && showSubmenu}
              disabled={!available && probed}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => {
                setActive(index);
                setMenuLevel("models");
              }}
              onClick={() => {
                if (!available && probed) return;
                setActive(index);
                if (modelsFor(harness).length > 0) setMenuLevel("models");
              }}
              className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] leading-none ${
                !available && probed
                  ? "text-content/30"
                  : highlighted
                    ? "bg-selection text-content"
                    : "text-content hover:bg-content/5"
              }`}
            >
              <HarnessIcon harness={harness} className="size-3.5" />
              <span className="min-w-0 flex-1 truncate">
                {HARNESS_TITLE[harness]}
              </span>
              {modelsFor(harness).length > 0 ? (
                <ChevronRight aria-hidden
                  className="size-3.5 shrink-0 text-content/40"
                  strokeWidth={1.75}
                />
              ) : null}
            </button>
          );
        })
      )}
    </Popover>
  );
}
