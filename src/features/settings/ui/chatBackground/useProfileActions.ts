import { useCallback, useState } from "react";
import { save } from "../../../../platform/tauri/dialogs";
import { confirmAction } from "../../../../shared/lib/dialogs";
import { pickFiles } from "../../../../platform/tauri/fs";
import { useLocale } from "../../../../shared/lib/locale";
import {
  applyChatBackgroundProfile,
  syncScheduledChatBackground,
} from "../../model/appearance";
import {
  PROFILE_NAME_MAX_CHARS,
  deleteProfile,
  duplicateProfile,
  exportProfileToFile,
  importProfileFromFile,
  loadProfileStore,
  renameProfile,
  saveCurrentAsProfile,
  saveProfileSchedule,
  type BackgroundProfile,
  type BackgroundProfileSchedule,
} from "../../model/chatBackground/profiles";
import { collectOrphanChatBackgrounds } from "../../../projects/model/chatBackground";

const ILLEGAL_FILE_NAME_CHARS = /[\\/:*?"<>|]/g;

function fileName(name: string): string {
  const clean = name.replace(ILLEGAL_FILE_NAME_CHARS, "-").trim();
  return `${clean || "profile"}.json`;
}

/** Store, dialogs, busy/error and every profile/schedule mutation. */
export function useProfileActions(onApplied: () => void) {
  const { t } = useLocale();
  const [store, setStore] = useState(loadProfileStore);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  const refresh = useCallback(() => setStore(loadProfileStore()), []);
  const clearError = useCallback(() => setError(null), []);
  const fail = useCallback((cause: unknown) => {
    setError(cause instanceof Error ? cause.message : String(cause));
  }, []);

  const onSaveCurrent = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      if (!(await saveCurrentAsProfile(name))) {
        setError(
          t("settings.appearance.chat_background.profiles.name_invalid", {
            max: PROFILE_NAME_MAX_CHARS,
          }),
        );
        return;
      }
      setName("");
      setSaveOpen(false);
      refresh();
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  }, [fail, name, refresh, t]);

  const onApply = useCallback(
    (profile: BackgroundProfile) => {
      setError(null);
      if (!applyChatBackgroundProfile(profile.config)) {
        setError(t("settings.appearance.chat_background.profiles.apply_failed"));
        return;
      }
      onApplied();
      setManageOpen(false);
    },
    [onApplied, t],
  );

  const onRename = useCallback(() => {
    if (!editingId) return;
    setError(null);
    if (!renameProfile(editingId, editingName)) {
      setError(
        t("settings.appearance.chat_background.profiles.name_invalid", {
          max: PROFILE_NAME_MAX_CHARS,
        }),
      );
      return;
    }
    setEditingId(null);
    refresh();
  }, [editingId, editingName, refresh, t]);

  const onDuplicate = useCallback(
    (profile: BackgroundProfile) => {
      setError(null);
      const copy = duplicateProfile(
        profile.id,
        t("settings.appearance.chat_background.profiles.duplicate_name", {
          name: profile.name,
        }),
      );
      if (!copy) {
        setError(t("settings.appearance.chat_background.profiles.too_many"));
        return;
      }
      refresh();
    },
    [refresh, t],
  );

  const onDelete = useCallback(
    async (profile: BackgroundProfile) => {
      setError(null);
      const confirmed = await confirmAction(
        t("settings.appearance.chat_background.profiles.delete_confirm", {
          name: profile.name,
        }),
        { kind: "warning" },
      );
      if (!confirmed) return;
      if (!deleteProfile(profile.id)) {
        setError(t("settings.appearance.chat_background.profiles.delete_failed"));
        return;
      }
      refresh();
      // The image is kept until no other profile mentions it.
      void collectOrphanChatBackgrounds().catch(() => undefined);
    },
    [refresh, t],
  );

  const onExport = useCallback(
    async (profile: BackgroundProfile) => {
      setError(null);
      setBusy(true);
      try {
        const path = await save({
          title: t("settings.appearance.chat_background.profiles.export"),
          defaultPath: fileName(profile.name),
          filters: [
            {
              name: t(
                "settings.appearance.chat_background.profiles.file_filter",
              ),
              extensions: ["json"],
            },
          ],
        });
        if (!path) return;
        await exportProfileToFile(profile, path);
      } catch (cause) {
        fail(cause);
      } finally {
        setBusy(false);
      }
    },
    [fail, t],
  );

  const onImport = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const paths = await pickFiles(
        t("settings.appearance.chat_background.profiles.import"),
      );
      if (!paths?.length) return;
      for (const path of paths) await importProfileFromFile(path);
      refresh();
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  }, [fail, refresh, t]);

  const onSchedule = useCallback(
    (patch: Partial<BackgroundProfileSchedule>) => {
      setError(null);
      const next = saveProfileSchedule({ ...store.schedule, ...patch });
      if (!next) {
        setError(t("settings.common.storage_failed"));
        return;
      }
      setStore({ ...store, schedule: next });
      if (syncScheduledChatBackground(true)) onApplied();
    },
    [onApplied, store, t],
  );

  const startRename = useCallback((profile: BackgroundProfile) => {
    setEditingId(profile.id);
    setEditingName(profile.name);
  }, []);

  const cancelRename = useCallback(() => setEditingId(null), []);

  return {
    store,
    name,
    setName,
    editingId,
    editingName,
    setEditingName,
    error,
    busy,
    saveOpen,
    setSaveOpen,
    manageOpen,
    setManageOpen,
    clearError,
    onSaveCurrent,
    onApply,
    onRename,
    onDuplicate,
    onDelete,
    onExport,
    onImport,
    onSchedule,
    startRename,
    cancelRename,
  };
}
