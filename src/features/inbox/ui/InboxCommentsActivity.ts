export type InboxComment = {
  id: string;
  kind: string;
  author: string;
  authorAvatarUrl?: string;
  body: string;
  createdAt: string;
  url: string;
  state: string;
  path: string;
  line: number | null;
  resolved: boolean;
  threadId?: string;
  replies: InboxComment[];
};

export type InboxCommit = {
  oid: string;
  messageHeadline: string;
  author: string;
  committedDate: string;
  url: string;
};

export type InboxThread = {
  comments: InboxComment[];
  /** When present, commits interleave with comments in time order. */
  commits?: InboxCommit[];
  truncated: boolean;
};

export type ActivityEntry =
  | { kind: "comment"; at: number; comment: InboxComment }
  | { kind: "commit"; at: number; commit: InboxCommit };

/** Comments and commits as one stream, oldest first. */
export function activityTimeline(thread: InboxThread): ActivityEntry[] {
  return [
    ...thread.comments.map((comment): ActivityEntry => ({
      kind: "comment",
      at: Date.parse(comment.createdAt) || 0,
      comment,
    })),
    ...(thread.commits ?? []).map((commit): ActivityEntry => ({
      kind: "commit",
      at: Date.parse(commit.committedDate) || 0,
      commit,
    })),
  ].sort((left, right) => left.at - right.at);
}

export type TimelineItem =
  | { kind: "comment"; comment: InboxComment }
  | { kind: "commits"; author: string; commits: InboxCommit[] };

/** Back-to-back commits by one author read as a single push on the rail. */
export function timelineItems(entries: ActivityEntry[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const entry of entries) {
    if (entry.kind === "comment") {
      items.push({ kind: "comment", comment: entry.comment });
      continue;
    }
    const last = items[items.length - 1];
    if (last?.kind === "commits" && last.author === entry.commit.author) {
      last.commits.push(entry.commit);
    } else {
      items.push({
        kind: "commits",
        author: entry.commit.author,
        commits: [entry.commit],
      });
    }
  }
  return items;
}

/** Reviews without a note are events, not conversation. */
export function isReviewEvent(comment: InboxComment): boolean {
  return (
    comment.kind === "review" &&
    comment.body.trim().length === 0 &&
    comment.replies.length === 0
  );
}

/** Conversation count: comments and replies, minus bare review events when
 *  the commit rail already carries them. */
export function countThreadComments(thread: InboxThread): number {
  return thread.comments.reduce(
    (total, comment) =>
      thread.commits && isReviewEvent(comment)
        ? total
        : total + 1 + comment.replies.length,
    0,
  );
}
