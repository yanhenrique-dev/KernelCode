import { useLocale } from "../../../shared/lib/locale";
import { Modal, ModalBody } from "../../../shared/ui/Modal";
import { ProjectBackgroundDialogEffect } from "./ProjectBackgroundDialogEffect";
import { ProjectBackgroundDialogPreview } from "./ProjectBackgroundDialogPreview";
import { ProjectBackgroundDialogVisibility } from "./ProjectBackgroundDialogVisibility";
import { useProjectBackgroundDialog } from "./ProjectBackgroundDialogState";

type Props = {
  project: string;
  name: string;
  /**
   * Only the image can change: it shows as a dimmed Haze on every chat, and
   * nothing falls back to the global background. A Mono's chat is like this.
   */
  locked?: boolean;
  onClose: () => void;
};

export function ProjectBackgroundDialog({
  project,
  name,
  locked = false,
  onClose,
}: Props) {
  const { t } = useLocale();
  const dialog = useProjectBackgroundDialog(project, locked);

  return (
    <Modal
      title={t("project.bg.title")}
      description={t("project.bg.description", { name })}
      size="sm"
      onClose={onClose}
    >
      <ModalBody className="gap-5">
        <ProjectBackgroundDialogPreview
          name={name}
          locked={locked}
          busy={dialog.busy}
          error={dialog.error}
          hasSource={dialog.hasSource}
          previewImage={dialog.previewImage}
          originalSrc={dialog.originalSrc}
          imageSize={dialog.imageSize}
          pane={dialog.pane}
          previewMode={dialog.previewMode}
          onPreviewModeChange={dialog.setPreviewMode}
          emptyOpacity={dialog.emptyOpacity}
          sessionOpacity={dialog.sessionOpacity}
          previewEffect={dialog.previewEffect}
          effectParams={dialog.previewParams}
          layout={dialog.previewLayout}
          adjust={dialog.adjust}
          onChoose={dialog.choose}
        />

        {dialog.hasSource && !locked ? (
          <ProjectBackgroundDialogEffect
            effect={dialog.effect}
            effectOptions={dialog.effectOptions}
            params={dialog.params}
            paramSpecs={dialog.paramSpecs}
            onEffectChange={dialog.updateEffect}
            onParamChange={dialog.updateEffectParam}
          />
        ) : null}

        {locked ? null : (
          <ProjectBackgroundDialogVisibility
            scope={dialog.scope}
            emptyOpacity={dialog.emptyOpacity}
            sessionOpacity={dialog.sessionOpacity}
            onScopeChange={dialog.updateScope}
            onOpacityChange={dialog.updateOpacity}
          />
        )}

        {dialog.hasSource ? (
          <button
            type="button"
            onClick={() => void dialog.removeImage()}
            disabled={dialog.busy}
            className="w-full rounded-md border border-content/10 px-2.5 py-1.5 text-[12px] text-red-400 hover:border-red-400/40 hover:bg-red-400/10 disabled:opacity-40"
          >
            {t("project.bg.remove")}
          </button>
        ) : null}
      </ModalBody>
    </Modal>
  );
}
