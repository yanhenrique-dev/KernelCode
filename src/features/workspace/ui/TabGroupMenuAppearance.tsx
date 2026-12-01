import {
  useEffect,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  ImagePlus,
  Trash2,
} from "../../../shared/ui/icons";
import { normalizeHex } from "../../../shared/lib/colorUtils";
import { useLocale } from "../../../shared/lib/locale";
import { projectKey } from "../../../shared/lib/paths";
import {
  clearProjectLogo,
  pickAndSetProjectLogo,
} from "../../projects/model/projectLogos";
import {
  effectivePets,
  resolveEffectiveMascot,
} from "../../projects/model/customPets";
import { TAB_GROUP_COLORS } from "../model/tabGroups";
import {
  ColorPickerPopover,
  ColorSwatchRow,
} from "../../../shared/ui/ColorPickerPopover";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { logError } from "../../../shared/lib/log";
import type { TabGroupMenuProps } from "./TabGroupMenuTypes";
import { TabGroupMenuMascotSwatch } from "./TabGroupMenuRows";

type AppearanceProps = Pick<
  TabGroupMenuProps,
  | "groupId"
  | "colorIndex"
  | "customColor"
  | "currentColor"
  | "logoPath"
  | "logoProject"
  | "mascotName"
  | "mascotProject"
  | "onColorChange"
  | "onCustomColorChange"
  | "onMascotChange"
  | "onLogoChange"
  | "onClose"
> & {
  name: string;
  onNameChange: (value: string) => void;
  onCommitName: () => void;
  customPickerOpen: boolean;
  setCustomPickerOpen: Dispatch<SetStateAction<boolean>>;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Clears the sliding highlight when the pointer enters a control. */
  onHover: () => void;
};

/** Name, logo, color and mascot controls at the top of the group menu. */
export function TabGroupMenuAppearance({
  groupId,
  colorIndex,
  customColor,
  currentColor,
  logoPath,
  logoProject,
  mascotName,
  mascotProject,
  onColorChange,
  onCustomColorChange,
  onMascotChange,
  onLogoChange,
  onClose,
  name,
  onNameChange,
  onCommitName,
  customPickerOpen,
  setCustomPickerOpen,
  inputRef,
  onHover,
}: AppearanceProps) {
  const { t } = useLocale();

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [inputRef]);

  const shownMascot = resolveEffectiveMascot(mascotProject, mascotName).name;

  return (
    <>
      <input
        ref={inputRef}
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        onBlur={onCommitName}
        aria-label={t("menu.group.name")}
        onMouseEnter={onHover}
        className="mb-2 w-full rounded-lg border border-content/10 bg-content/5 px-2.5 py-1.5 text-[13px] text-content outline-none ring-accent/40 focus:ring-1"
      />

      {logoProject ? (
        <div
          className="mb-2 flex items-center gap-2 px-0.5"
          onMouseEnter={onHover}
        >
          <button
            type="button"
            title={logoPath ? t("ws.logo_change") : t("ws.logo_add")}
            aria-label={logoPath ? t("ws.logo_change") : t("ws.logo_add")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              void (async () => {
                try {
                  const path = await pickAndSetProjectLogo(logoProject);
                  if (path) onLogoChange();
                } catch (error) {
                  logError("Failed to save project logo:", error);
                } finally {
                  onClose();
                }
              })();
            }}
            className="grid size-9 shrink-0 place-items-center rounded-lg border border-content/10 bg-content/5 hover:bg-content/10"
          >
            <ProjectLogoIcon
              path={logoPath}
              className="size-5"
              imageClassName="size-5"
              fallback={ImagePlus}
              fallbackStrokeWidth={1.75}
            />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-content/50">
              {t("menu.group.logo_title")}
            </p>
            <p className="line-clamp-2 text-[12px] leading-snug text-content/70">
              {logoPath
                ? t("menu.group.logo_shown")
                : t("menu.group.logo_optional")}
            </p>
          </div>
          {logoPath ? (
            <button
              type="button"
              title={t("menu.group.logo_remove")}
              aria-label={t("menu.group.logo_remove")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                void clearProjectLogo(projectKey(logoProject))
                  .then(onLogoChange)
                  .catch((error: unknown) => {
                    logError("Failed to remove project logo:", error);
                  });
              }}
              className="grid size-7 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/10 hover:text-content"
            >
              <Trash2 aria-hidden className="size-3.5" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mb-2" onMouseEnter={onHover}>
        <p className="mb-1 px-0.5 text-[11px] text-content/50">
          {t("menu.group.color")}
        </p>
        <ColorSwatchRow
          colors={TAB_GROUP_COLORS}
          colorIndex={colorIndex}
          customColor={customColor}
          customPickerOpen={customPickerOpen}
          onPickIndex={(index) => {
            setCustomPickerOpen(false);
            onColorChange(groupId, index === 0 ? null : index);
          }}
          onToggleCustom={() => setCustomPickerOpen((open) => !open)}
        />
      </div>

      {customPickerOpen ? (
        <ColorPickerPopover
          value={customColor ?? normalizeHex(currentColor)}
          onChange={(color) => onCustomColorChange(groupId, color)}
        />
      ) : null}

      <div className="mb-2 px-0.5" onMouseEnter={onHover}>
        <p className="mb-1 text-[11px] text-content/50">
          {t("mono.settings.mascot")}
        </p>
        <div
          role="group"
          aria-label={t("mono.settings.mascot")}
          className="flex flex-wrap items-center gap-1"
        >
          {effectivePets().map((mascot) => (
            <TabGroupMenuMascotSwatch
              key={mascot.name}
              title={mascot.name}
              selected={shownMascot === mascot.name}
              onPick={() => onMascotChange(groupId, mascot.name)}
            >
              <ProjectMascot
                project={groupId}
                name={mascot.name}
                className="size-4 text-content/75"
              />
            </TabGroupMenuMascotSwatch>
          ))}
        </div>
      </div>
    </>
  );
}
