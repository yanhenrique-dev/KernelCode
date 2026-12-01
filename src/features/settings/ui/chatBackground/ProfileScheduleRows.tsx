import { useLocale } from "../../../../shared/lib/locale";
import type {
  BackgroundProfile,
  BackgroundProfileSchedule,
  ProfileScheduleMode,
} from "../../model/chatBackground/profiles";
import { Row, Segmented, Select } from "../controls";

const TIME_CLASS =
  "h-6 rounded-md border border-content/15 bg-transparent px-1.5 text-[12px] text-content/80 outline-none focus:border-accent";

type Props = {
  profiles: readonly BackgroundProfile[];
  schedule: BackgroundProfileSchedule;
  onSchedule: (patch: Partial<BackgroundProfileSchedule>) => void;
};

/** The schedule row and the theme/clock slot rows it reveals. */
export function ProfileScheduleRows({ profiles, schedule, onSchedule }: Props) {
  const { t } = useLocale();
  const hasProfiles = profiles.length > 0;
  const mode = schedule.mode;
  const profileOptions = [
    {
      value: "",
      label: t("settings.appearance.chat_background.profiles.schedule.none"),
    },
    ...profiles.map((profile) => ({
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
      value={schedule[key] ?? ""}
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
            {slot(
              "lightId",
              t("settings.appearance.chat_background.profiles.schedule.light"),
            )}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.dark",
            )}
          >
            {slot(
              "darkId",
              t("settings.appearance.chat_background.profiles.schedule.dark"),
            )}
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
            {slot(
              "dayId",
              t("settings.appearance.chat_background.profiles.schedule.day"),
            )}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.night",
            )}
          >
            {slot(
              "nightId",
              t("settings.appearance.chat_background.profiles.schedule.night"),
            )}
          </Row>
          <Row
            label={t(
              "settings.appearance.chat_background.profiles.schedule.window",
            )}
          >
            <input
              type="time"
              value={schedule.dayStart}
              aria-label={t(
                "settings.appearance.chat_background.profiles.schedule.start",
              )}
              onChange={(event) => onSchedule({ dayStart: event.target.value })}
              className={TIME_CLASS}
            />
            <input
              type="time"
              value={schedule.dayEnd}
              aria-label={t(
                "settings.appearance.chat_background.profiles.schedule.end",
              )}
              onChange={(event) => onSchedule({ dayEnd: event.target.value })}
              className={TIME_CLASS}
            />
          </Row>
        </>
      ) : null}
    </>
  );
}
