import { useRef, useState } from "react";

import { InboxNotificationMenu } from "../../features/inbox/ui/InboxNotificationMenu";
import {
  collectRailProjects,
  type RecentProject,
} from "../../features/projects/model/recents";

type Point = { x: number; y: number };

/**
 * The inbox button's context menu, shared by the sidebar picker and the
 * compact rail. Both open it from the focused trigger and return focus there
 * when it closes.
 */
export function useRailInboxMenu({
  cwd,
  recents,
  onOpenNotificationSettings,
}: {
  cwd: string;
  recents: RecentProject[];
  onOpenNotificationSettings?: (projectPath?: string) => void;
}) {
  const [menu, setMenu] = useState<Point | null>(null);
  const trigger = useRef<HTMLElement | null>(null);

  const open = (x: number, y: number) => {
    trigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setMenu({ x, y });
  };

  const element = menu ? (
    <InboxNotificationMenu
      {...menu}
      projectPaths={[...collectRailProjects(recents, cwd).keys()]}
      onOpenSettings={onOpenNotificationSettings}
      onClose={() => {
        setMenu(null);
        trigger.current?.focus();
      }}
    />
  ) : null;

  return { open, element };
}
