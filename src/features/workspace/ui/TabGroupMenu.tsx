import {
  AppWindow,
  ChevronRight,
  ImagePlus,
  SquarePlus,
  Trash2,
  Ungroup,
  X,
  type IconComponent,
} from "../../../shared/ui/icons";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { normalizeHex } from "../../../shared/lib/colorUtils";
import { useLocale, type LocaleKey } from "../../../shared/lib/locale";
import { projectKey } from "../../../shared/lib/paths";
import { clearProjectLogo, pickAndSetProjectLogo } from "../../projects/model/projectLogos";
import { effectivePets, resolveEffectiveMascot } from "../../projects/model/customPets";
import { TAB_GROUP_COLORS } from "../model/tabGroups";
import { ColorPickerPopover, ColorSwatchRow } from "../../../shared/ui/ColorPickerPopover";
import { Popover } from "../../../shared/ui/Popover";
import { ProjectLogoIcon } from "../../projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { MOD } from "../../../platform/tauri/platform";
import { ExplorerMenu, type ExplorerMenuItem } from "../../files/ui/ExplorerMenu";
import { SlidingMenuHighlight } from "../../../shared/ui/SlidingMenuHighlight";

import { logError } from "../../../shared/lib/log";

export type TabGroupMenuAction =
  | "new-tab"
  | "new-window"
  | "close-group"
  | "ungroup"
  | "delete-group";

export type TabGroupMenuExtraItem = {
  id: string;
  label: string;
  description?: string;
  icon: IconComponent;
  danger?: boolean;
  sepBefore?: boolean;
  disabled?: boolean;
  submenu?: ExplorerMenuItem[];
};

type Props = {
  x: number;
  y: number;
  groupId: string;
  label: string;
  colorIndex: number | null;
  customColor: string | null;
  currentColor: string;
  logoPath: string | null;
  /** Original project directory for the logo picker. */
  logoProject?: string | null;
  /** Explicit mascot pick; null means the one hashed from `mascotProject`. */
  mascotName: string | null;
  /** Key the fallback mascot is hashed from — same one the icon uses. */
  mascotProject: string;
  onRename: (groupId: string, label: string) => void;
  onColorChange: (groupId: string, colorIndex: number | null) => void;
  onCustomColorChange: (groupId: string, color: string) => void;
  onMascotChange: (groupId: string, name: string | null) => void;
  onLogoChange: () => void;
  onPick: (action: TabGroupMenuAction) => void;
  onClose: () => void;
  ariaLabel?: string;
  /** When false, only name / logo / color controls are shown. */
  showActions?: boolean;
  /** Active state action shown before the name and appearance controls. */
  leadingAction?: Pick<TabGroupMenuExtraItem, "id" | "label" | "description" | "icon">;
  extraItems?: TabGroupMenuExtraItem[];
  /** Return false to keep the menu open after validation or persistence errors. */
  onExtraPick?: (id: string) => void | boolean;
  footer?: ReactNode;
};

const MENU_WIDTH = 272;

type MenuItem = {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  icon: IconComponent;
};

const ITEMS: (Omit<MenuItem, "label" | "id"> & {
  id: TabGroupMenuAction;
  labelKey: LocaleKey;
})[] = [
  {
    id: "new-tab",
    labelKey: "menu.group.new_tab",
    shortcut: `${MOD}T`,
    icon: SquarePlus,
  },
  {
    id: "new-window",
    labelKey: "menu.group.new_window",
    icon: AppWindow,
  },
  {
    id: "close-group",
    labelKey: "menu.group.close",
    shortcut: `${MOD}W`,
    icon: X,
  },
  {
    id: "ungroup",
    labelKey: "menu.group.ungroup",
    icon: Ungroup,
  },
  {
    id: "delete-group",
    labelKey: "menu.group.delete",
    danger: true,
    icon: Trash2,
  },
];

export function TabGroupMenu({
  x,
  y,
  groupId,
  label,
  colorIndex,
  customColor,
  currentColor,
  logoPath,
  logoProject,
  mascotName,
  mascotProject,
  onRename,
  onColorChange,
  onCustomColorChange,
  onMascotChange,
  onLogoChange,
  onPick,
  onClose,
  ariaLabel,
  showActions = true,
  leadingAction,
  extraItems,
  onExtraPick,
  footer,
}: Props) {
  const { t } = useLocale();
  const menuId = useId();
  const [submenu, setSubmenu] = useState<{
    item: TabGroupMenuExtraItem;
    anchor: HTMLButtonElement;
  } | null>(null);
  const submenuCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelSubmenuClose = () => {
    if (submenuCloseTimer.current != null) clearTimeout(submenuCloseTimer.current);
    submenuCloseTimer.current = null;
  };
  const closeSubmenu = () => {
    cancelSubmenuClose();
    submenu?.anchor.focus();
    setSubmenu(null);
  };
  const scheduleSubmenuClose = () => {
    cancelSubmenuClose();
    if (submenu) submenuCloseTimer.current = setTimeout(closeSubmenu, 180);
  };
  useEffect(() => cancelSubmenuClose, [submenu]);
  const pickExtra = (id: string) => {
    if (onExtraPick?.(id) !== false) onClose();
  };
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(label);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const [activeRow, setActiveRow] = useState<string | null>(null);
  const [menuList, setMenuList] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const shownMascot = resolveEffectiveMascot(mascotProject, mascotName).name;

  const commitName = () => {
    onRename(groupId, name.trim());
  };

  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" && e.target === input.current) {
      e.preventDefault();
      commitName();
      onClose();
    }
  };

  return (
    <>
      <Popover
        anchor={{ x, y }}
        side="right"
        gap={0}
        width={MENU_WIDTH}
        constrainHeight={false}
        onDismiss={(reason) => {
          if (reason === "escape" && submenu) closeSubmenu();
          else onClose();
        }}
        ignore={`[data-menu-owner="${menuId}"]`}
        data-menu-owner={menuId}
        role="menu"
        tabIndex={-1}
        aria-label={ariaLabel ?? t("menu.group.actions")}
        onKeyDown={onMenuKey}
        onContextMenu={(e) => e.preventDefault()}
        onMouseEnter={cancelSubmenuClose}
        onMouseLeave={scheduleSubmenuClose}
        className="p-2"
      >
        {leadingAction ? (
          <>
            <MenuRow
              item={leadingAction}
              onHover={() => setSubmenu(null)}
              onActive={() => setActiveRow(null)}
              onPick={() => pickExtra(leadingAction.id)}
            />
            <div role="separator" className="my-1 h-px bg-content/10" />
          </>
        ) : null}
        <input
            ref={input}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={commitName}
            aria-label={t("menu.group.name")}
            onMouseEnter={() => setActiveRow(null)}
            className="mb-2 w-full rounded-lg border border-content/10 bg-content/5 px-2.5 py-1.5 text-[13px] text-content outline-none ring-accent/40 focus:ring-1"
          />

        {logoProject ? (
          <div
            className="mb-2 flex items-center gap-2 px-0.5"
            onMouseEnter={() => setActiveRow(null)}
          >
            <button
              type="button"
              title={
                logoPath ? t("ws.logo_change") : t("ws.logo_add")
              }
              aria-label={
                logoPath ? t("ws.logo_change") : t("ws.logo_add")
              }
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
              <p className="text-[11px] text-content/50">{t("menu.group.logo_title")}</p>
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

        <div
          className="mb-2"
          onMouseEnter={() => setActiveRow(null)}
        >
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

        <div
          className="mb-2 px-0.5"
          onMouseEnter={() => setActiveRow(null)}
        >
          <p className="mb-1 text-[11px] text-content/50">
            {t("mono.settings.mascot")}
          </p>
          <div
            role="group"
            aria-label={t("mono.settings.mascot")}
            className="flex flex-wrap items-center gap-1"
          >
            {effectivePets().map((mascot) => (
              <MascotSwatch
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
              </MascotSwatch>
            ))}
          </div>
        </div>

        {showActions || (extraItems && extraItems.length > 0) ? (
          <div ref={setMenuList} className="relative isolate">
            <SlidingMenuHighlight activeKey={activeRow} container={menuList} />
            {showActions ? (
              <>
                <div
                  role="separator"
                  className="relative z-[1] my-1 h-px bg-content/10"
                />

                {ITEMS.slice(0, 2).map((item) => (
                  <MenuRow
                    key={item.id}
                    item={{ ...item, label: t(item.labelKey) }}
                    rowKey={item.id}
                    onActive={() => setActiveRow(item.id)}
                    onHover={() => setSubmenu(null)}
                    onPick={() => onPick(item.id)}
                  />
                ))}

                <div
                  role="separator"
                  className="relative z-[1] my-1 h-px bg-content/10"
                />

                {ITEMS.slice(2, 4).map((item) => (
                  <MenuRow
                    key={item.id}
                    item={{ ...item, label: t(item.labelKey) }}
                    rowKey={item.id}
                    onActive={() => setActiveRow(item.id)}
                    onHover={() => setSubmenu(null)}
                    onPick={() => onPick(item.id)}
                  />
                ))}

                <div
                  role="separator"
                  className="relative z-[1] my-1 h-px bg-content/10"
                />

                {ITEMS.slice(4).map((item) => (
                  <MenuRow
                    key={item.id}
                    item={{ ...item, label: t(item.labelKey) }}
                    rowKey={item.id}
                    onActive={() => setActiveRow(item.id)}
                    onHover={() => setSubmenu(null)}
                    onPick={() => onPick(item.id)}
                  />
                ))}
              </>
            ) : null}

            {extraItems && extraItems.length > 0 ? (
              <>
                <div
                  role="separator"
                  className="relative z-[1] my-1 h-px bg-content/10"
                />
                {extraItems.map((item) => (
                  <Fragment key={item.id}>
                    {item.sepBefore ? (
                      <div
                        role="separator"
                        className="relative z-[1] my-1 h-px bg-content/10"
                      />
                    ) : null}
                    <MenuRow
                      item={item}
                      rowKey={item.id}
                      expanded={submenu?.item.id === item.id}
                      onActive={() => setActiveRow(item.id)}
                      onHover={(anchor) =>
                        setSubmenu(
                          item.submenu && !item.disabled ? { item, anchor } : null,
                        )
                      }
                      onPick={(anchor) => {
                        if (item.submenu) setSubmenu({ item, anchor });
                        else pickExtra(item.id);
                      }}
                    />
                  </Fragment>
                ))}
              </>
            ) : null}
          </div>
        ) : null}
        {footer}
      </Popover>
      {submenu?.item.submenu ? (
        <ExplorerMenu
          anchor={submenu.anchor}
          ownerId={menuId}
          ariaLabel={submenu.item.label}
          items={submenu.item.submenu}
          onPick={pickExtra}
          onBack={closeSubmenu}
          onClose={closeSubmenu}
          onMouseEnter={cancelSubmenuClose}
          onMouseLeave={scheduleSubmenuClose}
        />
      ) : null}
    </>
  );
}

function MascotSwatch({
  title,
  selected,
  onPick,
  children,
}: {
  title: string;
  selected: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      title={title}
      aria-label={t("ws.mascot_aria", { title })}
      aria-pressed={selected}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      className={`grid size-5 shrink-0 place-items-center rounded-md ${
        selected
          ? "bg-selection-hover ring-1 ring-content/50"
          : "hover:bg-content/8"
      }`}
    >
      {children}
    </button>
  );
}

function MenuRow({
  item,
  onPick,
  onHover,
  onActive,
  rowKey,
  expanded,
}: {
  item: MenuItem & Pick<TabGroupMenuExtraItem, "disabled" | "submenu" | "description">;
  onPick: (anchor: HTMLButtonElement) => void;
  onHover?: (anchor: HTMLButtonElement) => void;
  onActive?: () => void;
  rowKey?: string;
  expanded?: boolean;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      role="menuitem"
      data-menu-row={rowKey}
      disabled={item.disabled}
      aria-haspopup={item.submenu ? "menu" : undefined}
      aria-expanded={item.submenu ? expanded : undefined}
      aria-label={item.description ? item.label : undefined}
      aria-description={item.description}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={(e) => {
        onActive?.();
        onHover?.(e.currentTarget);
      }}
      onFocus={() => onActive?.()}
      onClick={(e) => onPick(e.currentTarget)}
      onKeyDown={(e) => {
        if (item.submenu && e.key === "ArrowRight") {
          e.preventDefault();
          onPick(e.currentTarget);
        }
      }}
      className={`relative z-10 flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] leading-none ${
        item.disabled
          ? "text-content/30"
          : item.danger
            ? "text-red-300/90 hover:bg-red-500/15"
            : rowKey
              ? "text-content"
              : "text-content hover:bg-content/5"
      }`}
    >
      <Icon
        className={`size-3.5 shrink-0 ${
          item.danger ? "text-red-400/80" : "text-content/55"
        }`}
        strokeWidth={1.75}
      />
      <span className={`min-w-0 flex-1 leading-label ${item.description ? "py-2" : "truncate"}`}>
        {item.label}
        {item.description ? (
          <span className="mt-1 block text-[11px] leading-snug text-content/60">
            {item.description}
          </span>
        ) : null}
      </span>
      {item.submenu ? (
        <ChevronRight aria-hidden className="size-3.5 shrink-0 text-content/50" strokeWidth={1.75} />
      ) : null}
      {item.shortcut ? (
        <span className="shrink-0 text-[11px] text-content/40">
          {item.shortcut}
        </span>
      ) : null}
    </button>
  );
}
