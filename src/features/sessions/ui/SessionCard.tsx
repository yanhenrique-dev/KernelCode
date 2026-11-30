import {
  memo,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { useLocale } from "../../../shared/lib/locale";
import { SessionCardBody } from "./SessionCardBody";
import { SessionCardOrchestrationTree } from "./SessionCardOrchestration";
import { SessionCardPreview } from "./SessionCardPreview";
import { SessionCardStatus } from "./SessionCardStatus";
import { formatRelative, sessionCardPresentation } from "./sessionCardDisplay";
import type {
  SessionCardBodyActions,
  SessionCardProps,
} from "./sessionCardProps";
import { useSessionCardDrag } from "./useSessionCardDrag";
import { useSessionCardPrefetch } from "./useSessionCardPrefetch";
import { useSessionCardPreview } from "./useSessionCardPreview";

export const SessionCard = memo(function SessionCard(props: SessionCardProps) {
  const {
    session,
    dense = false,
    onSelect,
    onPrefetch,
    onPlaceOnPane,
    onListDrop,
    onListDropTargetChange,
    onContextMenu,
    onRename,
    onDelete,
  } = props;
  const { t } = useLocale();
  const prefetch = useSessionCardPrefetch(session.id, onPrefetch);
  const drag = useSessionCardDrag({
    sessionId: session.id,
    onPress: prefetch.prefetchNow,
    onPlaceOnPane,
    onListDrop,
    onListDropTargetChange,
  });
  const preview = useSessionCardPreview(dense, drag.dragging);

  const time = formatRelative(session.updatedAt, props.now, t);
  const status = (
    <SessionCardStatus
      needsApproval={props.needsApproval}
      busy={props.busy}
      done={props.done}
      draft={!!session.draft}
      orchestrated={!!session.orchestration}
      statusLabel={props.statusLabel}
      time={time}
      t={t}
    />
  );
  const { view, orchestrationExpanded, surfaceClassName } =
    sessionCardPresentation({
      props,
      t,
      status,
      time,
      previewOpen: preview.open,
      previewId: preview.id,
      dragging: drag.dragging,
    });

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      preview.close();
      onSelect(session.id, event);
      return;
    }
    if (event.key === "F2" && onRename) {
      event.preventDefault();
      onRename(session.id);
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && onDelete) {
      event.preventDefault();
      onDelete(session.id);
    }
  };

  const actions: SessionCardBodyActions = {
    onSelect,
    onOpenWorkItem: props.onOpenWorkItem,
    onArchive: props.onArchive,
    onKeyDown,
    onShowPreview: preview.show,
    onClosePreview: preview.close,
  };

  // Set once the card has painted, so only later changes animate.
  const cardShown = useRef(false);
  useEffect(() => {
    cardShown.current = true;
  }, []);

  return (
    <>
      <div className="group relative">
        <div
          ref={preview.anchorRef}
          title={dense ? undefined : view.title}
          data-session-card={session.id}
          data-orchestration-card={session.orchestration ? "true" : undefined}
          data-session-selected={props.isSelected ? "true" : undefined}
          data-tauri-drag-region="false"
          onPointerDown={drag.onPointerDown}
          onPointerDownCapture={preview.close}
          onPointerEnter={(event) => {
            prefetch.schedule();
            if (event.pointerType !== "touch") preview.show();
          }}
          onPointerLeave={() => {
            prefetch.cancel();
            if (preview.open) preview.scheduleClose();
          }}
          onClick={(event) => {
            preview.close();
            if (drag.shouldIgnoreClick()) return;
            onSelect(session.id, event);
          }}
          onContextMenu={(event) => {
            preview.close();
            onContextMenu?.(session.id, event);
          }}
          className={surfaceClassName}
        >
          {props.dropTarget ? (
            <div className="pointer-events-none absolute inset-0 rounded-md bg-accent/20" />
          ) : null}
          <SessionCardBody session={session} view={view} actions={actions} />
        </div>
        {dense && preview.open && preview.anchorRef.current ? (
          <SessionCardPreview
            anchor={preview.anchorRef.current}
            id={preview.id}
            session={session}
            status={status}
            onClose={preview.close}
            onPointerEnter={preview.cancelClose}
            onPointerLeave={preview.scheduleClose}
          />
        ) : null}
      </div>
      {/* Under the row, outside its highlight and its hover actions, like a
          tool step's rail. */}
      {session.orchestration && dense ? (
        // Opening under a row already on screen grows in and pushes the
        // list down; one the list loads with is simply there.
        <SessionCardOrchestrationTree
          sessionId={session.id}
          summary={session.orchestration}
          open={orchestrationExpanded}
          animateIn={cardShown.current}
        />
      ) : null}
    </>
  );
});
