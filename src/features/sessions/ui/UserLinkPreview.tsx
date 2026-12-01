import type { UserLink } from "../data/linkPreview";
import { UserLinkGenericPreview } from "./UserLinkGenericPreview";
import { UserLinkGithubPreview } from "./UserLinkGithubPreview";

export function UserLinkPreview({
  link,
  cwd,
  compact = false,
}: {
  link: UserLink;
  cwd?: string;
  compact?: boolean;
}) {
  if (link.githubWorkItem) {
    const workItem = link.githubWorkItem;
    return (
      <UserLinkGithubPreview
        key={`${workItem.repo}:${workItem.kind}:${workItem.number}`}
        link={link}
        workItem={workItem}
        cwd={cwd}
        compact={compact}
      />
    );
  }
  return <UserLinkGenericPreview link={link} />;
}
