import { useLocale } from "../../../shared/lib/locale";
import type { LocaleKey } from "../../../shared/lib/localeStrings";
import { settingDomId } from "./settingsContext";

export const CHAT_BACKGROUND_TABS = [
  { id: "image", label: "settings.appearance.chat_background.tab.image" },
  { id: "effects", label: "settings.appearance.chat_background.tab.effects" },
  { id: "profiles", label: "settings.appearance.chat_background.tab.profiles" },
] as const;

export type ChatBackgroundTab = (typeof CHAT_BACKGROUND_TABS)[number]["id"];

/** Without a background there is nothing to tune, but saved profiles still
 * have to be reachable so one can be applied. */
export const PROFILES_TAB_ONLY = CHAT_BACKGROUND_TABS.filter(
  (entry) => entry.id === "profiles",
);

export function ChatBackgroundTabBar({
  tabs,
  tab,
  onChange,
}: {
  tabs: readonly { id: ChatBackgroundTab; label: LocaleKey }[];
  tab: ChatBackgroundTab;
  onChange: (tab: ChatBackgroundTab) => void;
}) {
  const { t } = useLocale();
  const select = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    onChange(next.id);
    requestAnimationFrame(() =>
      document.getElementById(`chat-background-tab-${next.id}`)?.focus(),
    );
  };

  return (
    <div
      role="tablist"
      aria-label={t("settings.appearance.chat_background.tabs.label")}
      className="flex items-center gap-4 border-b border-content/5 px-4"
    >
      {tabs.map(({ id, label }, index) => (
        <button
          key={id}
          id={`chat-background-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={settingDomId(`chat-background-panel-${id}`)}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              event.preventDefault();
              select(index + 1);
            } else if (event.key === "ArrowLeft") {
              event.preventDefault();
              select(index - 1);
            } else if (event.key === "Home") {
              event.preventDefault();
              select(0);
            } else if (event.key === "End") {
              event.preventDefault();
              select(tabs.length - 1);
            }
          }}
          className={`relative flex h-9 items-center text-[12px] leading-none ${
            tab === id ? "text-content" : "text-content/50 hover:text-content"
          }`}
        >
          {t(label)}
          {tab === id ? (
            <span className="absolute inset-x-0 bottom-0 h-0.5 bg-content" />
          ) : null}
        </button>
      ))}
    </div>
  );
}
