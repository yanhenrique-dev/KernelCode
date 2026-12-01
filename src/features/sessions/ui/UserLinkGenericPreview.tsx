import { useEffect, useState } from "react";

import { useLocale } from "../../../shared/lib/locale";
import {
  fetchLinkPreviewMetadata,
  type LinkPreviewMetadata,
  type UserLink,
} from "../data/linkPreview";
import { openExternalLink } from "./UserLinkHelpers";

function useLinkPreviewMetadata(url: string) {
  const [metadata, setMetadata] = useState<LinkPreviewMetadata | null>(null);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setMetadata(null);
    setFaviconFailed(false);
    void fetchLinkPreviewMetadata(url)
      .then((value) => {
        if (!cancelled) setMetadata(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [url]);

  return { metadata, faviconFailed, setFaviconFailed };
}

export function UserLinkGenericPreview({ link }: { link: UserLink }) {
  const { t } = useLocale();
  const { metadata, faviconFailed, setFaviconFailed } = useLinkPreviewMetadata(
    link.url,
  );
  const title = metadata?.title?.trim() || link.host;
  const favicon = faviconFailed ? null : metadata?.faviconDataUrl;

  return (
    <a
      href={link.url}
      data-user-link-preview
      title={link.url}
      aria-label={t("card.inbox.open_link", { title })}
      className="user-link-preview group mx-0.5 text-sky-400/90 hover:text-sky-300 hover:underline"
      onClick={(event) => openExternalLink(event, link.url)}
    >
      <span className="mr-1 inline-flex size-4 items-center justify-center overflow-hidden rounded bg-background-base/50 align-[-0.125em] text-[9px] font-semibold uppercase text-content/55">
        {favicon ? (
          <img
            src={favicon}
            alt=""
            width={16}
            height={16}
            draggable={false}
            className="size-3.5 object-contain"
            onError={() => setFaviconFailed(true)}
          />
        ) : (
          link.host.charAt(0)
        )}
      </span>
      <span className="user-link-preview-title font-medium group-hover:underline">
        {title}
      </span>
    </a>
  );
}
