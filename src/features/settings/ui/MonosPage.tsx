import { useLocale } from "../../../shared/lib/locale";
import { RotateCcw } from "../../../shared/ui/icons";
import { useMemo, useSyncExternalStore } from "react";
import { saveRailMonosPinned, useRailMonosPinned } from "../model/displayPrefs";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import {
  defaultMonoName,
  listMonos,
  monoLook,
  monoProjectsPhrase,
  monosSnapshot,
  subscribeMonos,
  updateMono,
  type Mono,
} from "../../monos/model/mono";
import { resetMonoDefaults } from "../../monos/model/monoFiles";
import { ConfirmReset } from "../../monos/ui/ConfirmReset";
import {
  loadMonosEnabled,
  saveMonosEnabled,
  subscribeMonosEnabled,
} from "../model/settings";
import { Group, Row, Toggle } from "./controls";

export function MonosPage() {
  const { t } = useLocale();
  const enabled = useSyncExternalStore(
    subscribeMonosEnabled,
    loadMonosEnabled,
    () => true,
  );
  const railPinned = useRailMonosPinned();
  const snapshot = useSyncExternalStore(subscribeMonos, monosSnapshot);
  const monos = useMemo(() => listMonos(), [snapshot]);

  return (
    <>
      <Group title={t("settings.section.monos.label")}>
        <Row
          id="monos-enabled"
          label={t("settings.monos.enabled.label")}
          description={t("settings.monos.enabled.description")}
        >
          <Toggle
            label={t("settings.monos.enabled.label")}
            on={enabled}
            onChange={saveMonosEnabled}
          />
        </Row>
        <Row
          id="rail-monos-pinned"
          label={t("settings.monos.rail_pin.label")}
          description={t("settings.monos.rail_pin.description")}
        >
          <Toggle
            label={t("settings.monos.rail_pin.label")}
            on={railPinned}
            onChange={saveRailMonosPinned}
            disabled={!enabled}
          />
        </Row>
      </Group>
      <Group
        id="mono-list"
        title={t("settings.monos.list.label")}
        description={t("settings.monos.list.description")}
      >
        {monos.length ? (
          monos.map((mono) => <MonoRow key={mono.id} mono={mono} />)
        ) : (
          <p className="px-4 py-3.5 text-[12px] text-content/45">
            {t("settings.monos.list.empty")}
          </p>
        )}
      </Group>
    </>
  );
}

function MonoRow({ mono }: { mono: Mono }) {
  const { t } = useLocale();
  const look = monoLook(mono);
  return (
    <Row
      label={
        <span className="flex min-w-0 items-center gap-2">
          <ProjectMascot
            project={look.name}
            name={look.mascot}
            color={look.color}
            className="size-4 shrink-0"
          />
          <span className="truncate">{look.name}</span>
        </span>
      }
      description={
        look.projects.length
          ? t("settings.monos.row.works_on", {
              projects: monoProjectsPhrase(look.projects, t),
            })
          : t("settings.monos.no_projects")
      }
    >
      <span className="text-[12px] leading-5 text-content/50">
        {t("settings.monos.row.show_spawned")}
      </span>
      <Toggle
        label={t("settings.monos.row.show_spawned_aria", { name: look.name })}
        on={mono.showStartedSessionsInSidebar === true}
        onChange={(on) =>
          updateMono(mono.id, (entry) => ({
            ...entry,
            showStartedSessionsInSidebar: on,
          }))
        }
      />
      <ConfirmReset
        label={t("settings.monos.reset.label")}
        title={t("settings.monos.reset.title", { name: look.name })}
        body={t("settings.monos.reset.body", {
          defaultName: defaultMonoName(look.mascot),
        })}
        kept={t("settings.monos.reset.kept")}
        failure={t("settings.monos.reset.failure")}
        onConfirm={() => resetMonoDefaults(mono.id)}
      >
        {(open, ref) => (
          <button
            ref={ref}
            type="button"
            title={t("settings.monos.reset_button.title")}
            aria-label={t("settings.monos.reset_button.aria", {
              name: look.name,
            })}
            onClick={open}
            className="grid size-7 place-items-center rounded-md text-content/40 transition-transform duration-150 hover:bg-content/10 hover:text-content active:scale-[0.96]"
          >
            <RotateCcw aria-hidden className="size-3.5" strokeWidth={1.75} />
          </button>
        )}
      </ConfirmReset>
    </Row>
  );
}
