import { useLocale } from "../../../shared/lib/locale";
import type { AppearanceSettings } from "./appearanceSettings";
import { ChatBackgroundEffectsPanel } from "./ChatBackgroundEffectsPanel";
import { ChatBackgroundImagePanel } from "./ChatBackgroundImagePanel";
import { ChatBackgroundPreviewPanel } from "./ChatBackgroundPreviewPanel";
import { ChatBackgroundTabBar } from "./ChatBackgroundTabBar";
import { ProfilesTab } from "./chatBackground/ProfilesTab";
import { Group } from "./controls";
import { settingDomId } from "./settingsContext";
import { useChatBackgroundCardState } from "./useChatBackgroundCardState";

export function ChatBackgroundCard({
  appearance,
}: {
  appearance: AppearanceSettings;
}) {
  const { t } = useLocale();
  const { background } = appearance;
  const state = useChatBackgroundCardState(background);
  const { hasSource, tab, visibleTabs, setTab } = state;

  return (
    <Group
      id="chat-background"
      title={t("settings.appearance.chat_background.title")}
      description={t("settings.appearance.chat_background.description")}
    >
      <ChatBackgroundPreviewPanel background={background} state={state} />
      {hasSource ? (
        <ChatBackgroundTabBar tabs={visibleTabs} tab={tab} onChange={setTab} />
      ) : (
        <div className="border-b border-content/5 px-4 pt-4 pb-2.5">
          <h3
            id="chat-background-profiles-heading"
            className="text-[12px] font-medium text-content/70"
          >
            {t("settings.appearance.chat_background.tab.profiles")}
          </h3>
          <p className="mt-1 text-[12px] leading-relaxed text-content/45">
            {t(
              "settings.appearance.chat_background.profiles.section_description",
            )}
          </p>
        </div>
      )}
      <div
        className="max-h-[min(60vh,26rem)] overflow-y-auto overscroll-contain"
        data-chat-bg-scroll
      >
        {hasSource ? (
          <>
            <ChatBackgroundImagePanel background={background} state={state} />
            <ChatBackgroundEffectsPanel background={background} state={state} />
          </>
        ) : null}
        <div
          id={settingDomId("chat-background-panel-profiles")}
          data-setting-id="chat-background-panel-profiles"
          role={hasSource ? "tabpanel" : "region"}
          aria-labelledby={
            hasSource
              ? "chat-background-tab-profiles"
              : "chat-background-profiles-heading"
          }
          hidden={hasSource ? tab !== "profiles" : undefined}
        >
          <ProfilesTab
            onApplied={background.reload}
            hasBackground={hasSource}
          />
        </div>
      </div>
    </Group>
  );
}
