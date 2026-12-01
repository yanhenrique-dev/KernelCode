import {
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { Popover } from "../../../shared/ui/Popover";
import { ExplorerMenu } from "../../files/ui/ExplorerMenu";
import { TabGroupMenuActions } from "./TabGroupMenuActions";
import { TabGroupMenuAppearance } from "./TabGroupMenuAppearance";
import { TabGroupMenuRow } from "./TabGroupMenuRows";
import type { TabGroupMenuProps } from "./TabGroupMenuTypes";
import { useTabGroupSubmenu } from "./useTabGroupSubmenu";

export type {
  TabGroupMenuAction,
  TabGroupMenuExtraItem,
} from "./TabGroupMenuTypes";

const MENU_WIDTH = 272;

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
}: TabGroupMenuProps) {
  const { t } = useLocale();
  const menuId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(label);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const [activeRow, setActiveRow] = useState<string | null>(null);
  const {
    submenu,
    setSubmenu,
    cancelSubmenuClose,
    closeSubmenu,
    scheduleSubmenuClose,
    pickExtra,
  } = useTabGroupSubmenu({ onExtraPick, onClose });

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
            <TabGroupMenuRow
              item={leadingAction}
              onHover={() => setSubmenu(null)}
              onActive={() => setActiveRow(null)}
              onPick={() => pickExtra(leadingAction.id)}
            />
            <div role="separator" className="my-1 h-px bg-content/10" />
          </>
        ) : null}
        <TabGroupMenuAppearance
          groupId={groupId}
          colorIndex={colorIndex}
          customColor={customColor}
          currentColor={currentColor}
          logoPath={logoPath}
          logoProject={logoProject}
          mascotName={mascotName}
          mascotProject={mascotProject}
          onColorChange={onColorChange}
          onCustomColorChange={onCustomColorChange}
          onMascotChange={onMascotChange}
          onLogoChange={onLogoChange}
          onClose={onClose}
          name={name}
          onNameChange={setName}
          onCommitName={commitName}
          customPickerOpen={customPickerOpen}
          setCustomPickerOpen={setCustomPickerOpen}
          inputRef={input}
          onHover={() => setActiveRow(null)}
        />
        <TabGroupMenuActions
          showActions={showActions}
          extraItems={extraItems}
          onPick={onPick}
          pickExtra={pickExtra}
          activeRow={activeRow}
          setActiveRow={setActiveRow}
          submenu={submenu}
          setSubmenu={setSubmenu}
        />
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
