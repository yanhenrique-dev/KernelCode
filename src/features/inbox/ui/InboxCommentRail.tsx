import type { ReactNode } from "react";

/** The single space between any two rail stops: headings, commits, reviews, comments. */
export const TIMELINE_GAP = "pb-3";

/** One stop on the activity rail: a node, and a line down to the next stop. */
export function TimelineStop({
  node,
  first,
  last,
  card = false,
  children,
}: {
  node: ReactNode;
  first: boolean;
  last: boolean;
  /** Centres the node on a comment card's header instead of a 20px row. */
  card?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <TimelineRail first={first} last={last} lead={card ? "h-2" : "h-0"}>
        {node}
      </TimelineRail>
      <div className={`min-w-0 flex-1 ${last ? "" : TIMELINE_GAP}`}>
        {children}
      </div>
    </li>
  );
}

/**
 * Rail column shared by every stop. The lead segment sets where the node sits,
 * so avatars, review icons and commit dots all land on their row's centre.
 */
function TimelineRail({
  first,
  last,
  lead,
  children,
}: {
  first: boolean;
  last: boolean;
  lead: string;
  children: ReactNode;
}) {
  return (
    <div aria-hidden className="flex w-5 shrink-0 flex-col items-center">
      <span
        className={`w-px shrink-0 ${lead} ${first ? "" : "bg-content/10"}`}
      />
      <div className="flex size-5 shrink-0 items-center justify-center">
        {children}
      </div>
      {last ? null : <span className="w-px flex-1 bg-content/10" />}
    </div>
  );
}

/** "name action · time" on a 20px row, the height every rail row shares. */
export function TimelineEventLine({
  name,
  action,
  time,
}: {
  name: string;
  action: string;
  time: string;
}) {
  return (
    <p className="flex h-5 min-w-0 items-center gap-1.5 text-[12px] text-content/50">
      <span className="min-w-0 truncate font-medium text-content">{name}</span>
      <span className="shrink-0">{action}</span>
      {time ? (
        <>
          <span aria-hidden>·</span>
          <span className="shrink-0">{time}</span>
        </>
      ) : null}
    </p>
  );
}
