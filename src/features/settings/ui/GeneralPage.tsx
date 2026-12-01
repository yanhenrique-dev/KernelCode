import { DiscordPresenceSettings } from "./DiscordPresenceSettings";
import { GeneralAlertsSection } from "./GeneralAlertsSection";
import {
  GeneralPowerSection,
  GeneralStartupSection,
} from "./GeneralSystemSections";
import { GeneralUpdateSection } from "./GeneralUpdateSection";
import { GeneralWorkspaceSection } from "./GeneralWorkspaceSection";
import { PerformanceSection } from "./PerformanceSection";

/**
 * General preferences, composed from the alert, workspace, startup/runtime and
 * update sections. Section order is the order of the settings page.
 */
export function GeneralPage({
  onOpenWhatsNew,
  notesSessionId,
  notesCwd,
}: {
  onOpenWhatsNew: (version: string) => void;
  /** Session whose notes-only grant the toggle grants or revokes. */
  notesSessionId?: string;
  notesCwd?: string;
}) {
  return (
    <>
      <GeneralAlertsSection />
      <GeneralWorkspaceSection
        notesSessionId={notesSessionId}
        notesCwd={notesCwd}
      />
      <GeneralStartupSection />
      <PerformanceSection />
      <GeneralPowerSection />
      <DiscordPresenceSettings />
      <GeneralUpdateSection onOpenWhatsNew={onOpenWhatsNew} />
    </>
  );
}
