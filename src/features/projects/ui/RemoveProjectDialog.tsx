import { useEffect, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { prettyCwd } from "../../../shared/lib/paths";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalTargetCard,
  modalButtonDanger,
  modalButtonGhost,
} from "../../../shared/ui/Modal";
import { Trash2 } from "../../../shared/ui/icons";
import { projectSessionCount } from "../model/projectData";

type Props = {
  name: string;
  path: string;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * Delete drops the project from the rail and its saved chats. The folder on
 * disk is left alone; opening it again brings the project back empty.
 */
export function RemoveProjectDialog({ name, path, onCancel, onConfirm }: Props) {
  const { t } = useLocale();
  const [sessions, setSessions] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void projectSessionCount(path).then((count) => {
      if (!cancelled) setSessions(count);
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  return (
    <Modal
      title={t("project.delete_aria", { name })}
      onClose={onCancel}
      size="sm"
    >
      <ModalBody>
        <ModalTargetCard
          icon={Trash2}
          label={t("project.delete_target")}
          value={name}
        />
        <p className="text-[12.5px] leading-[1.55] text-content/60">
          {t("project.delete_desc")}
          {sessions != null && sessions > 0 ? (
            <>
              {" "}
              {sessions === 1
                ? t("project.delete_sessions_one")
                : t("project.delete_sessions_many", { n: sessions })}
            </>
          ) : null}
        </p>
        <p className="truncate text-[11px] leading-tight text-content/40">
          {prettyCwd(path)}
        </p>
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onCancel} className={modalButtonGhost}>
          {t("settings.common.cancel")}
        </button>
        <button type="button" onClick={onConfirm} className={modalButtonDanger}>
          {t("menu.file.delete")}
        </button>
      </ModalFooter>
    </Modal>
  );
}
