import { type ReactNode } from "react";

type Props = {
  insetLayout: boolean;
  windowTitleBar?: ReactNode;
  sidebar: ReactNode;
  setInsetRailHost: (element: HTMLDivElement | null) => void;
  rightPanel?: ReactNode;
  footer?: ReactNode;
  overlays?: ReactNode;
  children: ReactNode;
};

/**
 * The workspace window frame: background, title bar, rail, card, right panel,
 * inset footer and the overlay layer. The body stays in `Workspace`, since it
 * is the part that reads workspace state.
 */
export function WorkspaceFrame({
  insetLayout,
  windowTitleBar,
  sidebar,
  setInsetRailHost,
  rightPanel,
  footer,
  overlays,
  children,
}: Props) {
  return (
    <div
      className={`workspace-background flex h-full flex-col text-content ${
        insetLayout
          ? "inset-shell inset-outer"
          : "bg-background-base/[var(--window-background-opacity)]"
      }`}
    >
      {windowTitleBar}
      <div className="flex min-h-0 min-w-0 flex-1">
        {insetLayout ? (
          <div
            ref={setInsetRailHost}
            className="inset-rail-host flex h-full shrink-0"
          >
            {sidebar}
          </div>
        ) : null}
        {/* `contents` keeps the classic layout's flat row; the inset layout
          stacks the tabs, the card and the footer. */}
        <div
          className={
            insetLayout
              ? "flex min-h-0 min-w-0 flex-1 flex-col"
              : "contents"
          }
        >
          <div
            className={
              insetLayout
                ? "inset-card mr-1.5 flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px] border border-stroke"
                : "contents"
            }
          >
            {insetLayout ? null : sidebar}

            <div
              className={`flex min-h-0 min-w-0 flex-1 flex-col${
                insetLayout ? "" : " body-glass"
              }`}
            >
              {children}
            </div>
            {rightPanel}
          </div>
          {insetLayout ? footer : null}
        </div>
      </div>
      {overlays}
    </div>
  );
}
