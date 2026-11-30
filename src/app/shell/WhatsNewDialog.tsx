import {
  formatReleaseDate,
  localizeReleaseNotes,
  presentReleaseNotes,
  releaseNotesTitle,
} from "../../features/workspace/model/releaseNotes";
import { localizedReleaseNotes } from "../../features/workspace/model/releaseNotesI18n";
import { AgentMarkdown } from "../../features/sessions/ui/AgentMarkdown";
import { Modal } from "../../shared/ui/Modal";
import { useLocale } from "../../shared/lib/locale";

type Props = {
  version: string;
  onClose: () => void;
};

export function WhatsNewBody({ version }: { version: string }) {
  const { t, locale } = useLocale();
  const notes = presentReleaseNotes(version);
  const title = releaseNotesTitle(version);
  const body = localizedReleaseNotes(locale, version) ?? notes?.markdown;

  return (
    <article aria-label={title} className="px-5 py-4">
      {body ? (
        <AgentMarkdown
          className="whats-new-md"
          text={localizeReleaseNotes(body, t)}
          streaming={false}
        />
      ) : (
        <p className="text-[13px] text-content/60">
          {t("surface.release.unavailable")}
        </p>
      )}
    </article>
  );
}

export function WhatsNewDialog({ version, onClose }: Props) {
  const { t } = useLocale();
  const notes = presentReleaseNotes(version);
  const date = notes?.date ? formatReleaseDate(notes.date) : null;

  return (
    <Modal
      onClose={onClose}
      title={t("settings.general.update.whats_new")}
      description={`KernelCode ${version}${date ? ` · ${date}` : ""}`}
      size="md"
      className="h-[min(72vh,640px)]"
    >
      <WhatsNewBody version={version} />
    </Modal>
  );
}
