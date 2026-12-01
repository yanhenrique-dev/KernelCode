import { useCallback, useState } from "react";
import { save } from "../../../../platform/tauri/dialogs";
import { confirmAction } from "../../../../shared/lib/dialogs";
import { pickFiles } from "../../../../platform/tauri/fs";
import { useLocale } from "../../../../shared/lib/locale";
import { SecondaryButton } from "../../../../shared/ui/SecondaryButton";
import {
  Modal,
  ModalBody,
  ModalError,
  ModalFooter,
  modalButtonDanger,
  modalButtonGhost,
  modalButtonPrimary,
  modalButtonSecondary,
  modalInput,
} from "../../../../shared/ui/Modal";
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
  type ProfileScheduleMode,
} from "../../model/chatBackground/profiles";
import { collectOrphanChatBackgrounds } from "../../../projects/model/chatBackground";
import { Row, Segmented, Select } from "../controls";

const TIME_CLASS =
  "h-6 rounded-md border border-content/15 bg-transparent px-1.5 text-[12px] text-content/80 outline-none focus:border-accent";
const ILLEGAL_FILE_NAME_CHARS = /[\\/:*?"<>|]/g;

function fileName(name: string): string {
  const clean = name.replace(ILLEGAL_FILE_NAME_CHARS, "-").trim();
  return `${clean || "profile"}.json`;
}

/** Save, apply and schedule whole backgrounds. The image travels with an
 * exported profile, so the same file opens on another machine. */
export function ProfilesTab({
  onApplied,
  hasBackground,
}: {
  onApplied: () => void;
  hasBackground: boolean;
}) {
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

  const mode = store.schedule.mode;
  const hasProfiles = store.profiles.length > 0;
  const profileOptions = [
    {
      value: "",
      label: t("settings.appearance.chat_background.profiles.schedule.none"),
    },
    ...store.profiles.map((profile) => ({
      value: profile.id,
      label: profile.name,
    })),
  ];
  const slot = (
    key: "lightId" | "darkId" | "dayId" | "nightId",
    label: string,
  ) => (
    <Select
      label={label}
      value={store.schedule[key] ?? ""}
      options={profileOptions}
      onChange={(value) =>
        onSchedule({
          [key]: value || undefined,
        })
      }
    />
  );

  return (
    <>
      <Row
        label={t("settings.appearance.chat_background.profiles.label")}
        description={t(
          hasBackground
            ? "settings.appearance.chat_background.profiles.description"
            : "settings.appearance.chat_background.profiles.description_empty",
        )}
      >
        <SecondaryButton
          onClick={() => {
            setError(null);
            setSaveOpen(true);
          }}
          disabled={busy || !hasBackground}
        >
          {t("settings.appearance.chat_background.profiles.save_profile")}
        </SecondaryButton>
        <SecondaryButton onClick={() => void onImport()} disabled={busy}>
          {t("settings.appearance.chat_background.profiles.import")}
        </SecondaryButton>
      </Row>
      <Row
        label={t("settings.appearance.chat_background.profiles.saved")}
        description={t(
          hasProfiles
            ? "settings.appearance.chat_background.profiles.saved_description"
            : "settings.appearance.chat_background.profiles.saved_empty",
        )}
      >
        <SecondaryButton
          onClick={() => {
            setError(null);
            setManageOpen(true);
          }}
          disabled={!hasProfiles}
        >
          {t("settings.appearance.chat_background.profiles.manage")}
        </SecondaryButton>
      </Row>
      <Row
        label={t("settings.appearance.chat_background.profiles.schedule.label")}
        description={t(
          hasProfiles
            ? "settings.appearance.chat_background.profiles.schedule.description"
            : "settings.appearance.chat_background.profiles.schedule.empty_description",
        )}
      >
        <Segmented<ProfileScheduleMode>
          label={t(
            "settings.appearance.chat_background.profiles.schedule.mode.label",
          )}
          value={mode}
          disabled={!hasProfiles}
          options={[
            {
              value: "off",
              label: t(
                "settings.appearance.chat_background.profiles.schedule.mode.off",
              ),
            },
            {
              value: "theme",
              label: t(
                "settings.appearance.chat_background.profiles.schedule.mode.theme",
              ),
            },
            {
              value: "clock",
              label: t(
                "settings.appearance.chat_background.profiles.schedule.mode.clock",
              ),
            },
          ]}
          onChange={(next) => onSchedule({ mode: next })}
        />
      </Row>
      {mode === "theme" ? (
        <>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.light",
            )}
          >
            {slot("lightId", t("settings.appearance.chat_background.profiles.schedule.light"))}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.dark",
            )}
          >
            {slot("darkId", t("settings.appearance.chat_background.profiles.schedule.dark"))}
          </Row>
        </>
      ) : null}
      {mode === "clock" ? (
        <>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.day",
            )}
          >
            {slot("dayId", t("settings.appearance.chat_background.profiles.schedule.day"))}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.night",
            )}
          >
            {slot("nightId", t("settings.appearance.chat_background.profiles.schedule.night"))}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.window",
            )}
          >
            <input
              type="time"
              value={store.schedule.dayStart}
              aria-label={t(
                "settings.appearance.chat_background.profiles.schedule.start",
              )}
              onChange={(event) => onSchedule({ dayStart: event.target.value })}
              className={TIME_CLASS}
            />
            <input
              type="time"
              value={store.schedule.dayEnd}
              aria-label={t(
                "settings.appearance.chat_background.profiles.schedule.end",
              )}
              onChange={(event) => onSchedule({ dayEnd: event.target.value })}
              className={TIME_CLASS}
            />
          </Row>
        </>
      ) : null}
      {error && !saveOpen && !manageOpen ? (
        <div
          role="alert"
          className="border-t border-content/5 px-4 py-2 text-[12px] text-red-400"
        >
          {error}
        </div>
      ) : null}
      {saveOpen ? (
        <Modal
          title={t(
            "settings.appearance.chat_background.profiles.save_profile",
          )}
          description={t(
            "settings.appearance.chat_background.profiles.save_dialog_description",
          )}
          size="sm"
          onClose={() => {
            setSaveOpen(false);
            setError(null);
          }}
        >
          <ModalBody>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/60">
                {t(
                  "settings.appearance.chat_background.profiles.name_label",
                )}
              </span>
              <input
                type="text"
                autoFocus
                value={name}
                maxLength={PROFILE_NAME_MAX_CHARS}
                placeholder={t(
                  "settings.appearance.chat_background.profiles.name_placeholder",
                )}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && name.trim() && !busy)
                    void onSaveCurrent();
                }}
                className={`${modalInput} w-full`}
              />
            </label>
            {error ? <ModalError>{error}</ModalError> : null}
          </ModalBody>
          <ModalFooter>
            <button
              type="button"
              onClick={() => {
                setSaveOpen(false);
                setError(null);
              }}
              className={modalButtonGhost}
            >
              {t("settings.appearance.chat_background.profiles.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void onSaveCurrent()}
              disabled={!name.trim() || busy}
              className={modalButtonPrimary}
            >
              {t("settings.appearance.chat_background.profiles.save")}
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
      {manageOpen ? (
        <Modal
          title={t("settings.appearance.chat_background.profiles.manage")}
          description={t(
            "settings.appearance.chat_background.profiles.manage_description",
          )}
          size="md"
          onClose={() => {
            setManageOpen(false);
            setError(null);
          }}
        >
          {store.profiles.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-content/45">
              {t("settings.appearance.chat_background.profiles.empty")}
            </p>
          ) : (
            store.profiles.map((profile) => (
              <div
                key={profile.id}
                className="border-b border-content/5 px-4 py-3 last:border-b-0"
              >
                {editingId === profile.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      autoFocus
                      value={editingName}
                      maxLength={PROFILE_NAME_MAX_CHARS}
                      aria-label={t(
                        "settings.appearance.chat_background.profiles.rename",
                      )}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") onRename();
                        if (event.key === "Escape") setEditingId(null);
                      }}
                      className={`${modalInput} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      onClick={onRename}
                      className={modalButtonPrimary}
                    >
                      {t(
                        "settings.appearance.chat_background.profiles.save_name",
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className={modalButtonGhost}
                    >
                      {t(
                        "settings.appearance.chat_background.profiles.cancel",
                      )}
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="truncate text-[13px] font-medium text-content">
                      {profile.name}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onApply(profile)}
                        className={modalButtonPrimary}
                      >
                        {t(
                          "settings.appearance.chat_background.profiles.apply",
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(profile.id);
                          setEditingName(profile.name);
                        }}
                        className={modalButtonSecondary}
                      >
                        {t(
                          "settings.appearance.chat_background.profiles.rename",
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicate(profile)}
                        className={modalButtonSecondary}
                      >
                        {t(
                          "settings.appearance.chat_background.profiles.duplicate",
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onExport(profile)}
                        disabled={busy}
                        className={modalButtonSecondary}
                      >
                        {t(
                          "settings.appearance.chat_background.profiles.export",
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(profile)}
                        className={modalButtonDanger}
                      >
                        {t(
                          "settings.appearance.chat_background.profiles.delete",
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
          {error ? (
            <div className="px-4 py-3">
              <ModalError>{error}</ModalError>
            </div>
          ) : null}
          <ModalFooter>
            <button
              type="button"
              onClick={() => {
                setManageOpen(false);
                setError(null);
              }}
              className={modalButtonGhost}
            >
              {t("settings.common.close")}
            </button>
          </ModalFooter>
        </Modal>
      ) : null}
    </>
  );
}
