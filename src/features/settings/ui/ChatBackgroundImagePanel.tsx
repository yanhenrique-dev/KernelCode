import { useLocale } from "../../../shared/lib/locale";
import { Loader } from "../../../shared/ui/icons";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import {
  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
  CHAT_BACKGROUND_SCOPE_DEFAULT,
} from "../model/appearance";
import { middleEllipsis } from "./backgroundFormat";
import type { AppearanceSettings } from "./appearanceSettings";
import { ChatBackgroundFramingControls } from "./ChatBackgroundImageControls";
import { CardSection, ResetButton, Row, Segmented, Toggle } from "./controls";
import { settingDomId } from "./settingsContext";
import type { ChatBackgroundCardState } from "./useChatBackgroundCardState";

/** The image tab: the chosen file, its framing and where the background
 * applies. */
export function ChatBackgroundImagePanel({
  background,
  state,
}: {
  background: AppearanceSettings["background"];
  state: ChatBackgroundCardState;
}) {
  const { t } = useLocale();
  const {
    src,
    hasImage,
    tab,
    busy,
    fileName,
    fileMeta,
    imageSize,
    pane,
    applicationChanged,
  } = state;

  return (
    <div
      id={settingDomId("chat-background-panel-image")}
      data-setting-id="chat-background-panel-image"
      role="tabpanel"
      aria-labelledby="chat-background-tab-image"
      hidden={tab !== "image"}
      className={
        hasImage
          ? "xl:grid xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]"
          : undefined
      }
    >
      {hasImage ? (
        <>
          <div className="settings-row flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3.5 xl:col-start-2 xl:row-start-1 xl:border-l">
            {src ? (
              <img
                src={src}
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-md border border-content/10 object-cover"
              />
            ) : null}
            <div className="min-w-0 flex-1">
              <div
                className="truncate text-[13px] font-medium text-content"
                title={fileName}
              >
                {middleEllipsis(fileName)}
              </div>
              {fileMeta ? (
                <div className="mt-0.5 text-[12px] text-content/45">
                  {fileMeta}
                </div>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <SecondaryButton
                emphasis
                onClick={() => void background.onChoose()}
                disabled={busy}
              >
                {busy ? (
                  <Loader className="size-3.5 animate-spin" aria-hidden />
                ) : null}
                {t("settings.appearance.chat_background.change")}
              </SecondaryButton>
              <SecondaryButton
                onClick={() => void background.onClear()}
                disabled={busy}
                danger
              >
                {t("settings.appearance.chat_background.remove")}
              </SecondaryButton>
            </div>
          </div>
          <div className="xl:col-start-1 xl:row-start-1 xl:row-span-2">
            <ChatBackgroundFramingControls
              src={src}
              imageSize={imageSize}
              chatAspect={pane.aspect}
              paneWidth={pane.width}
              paneHeight={pane.height}
              layout={background.layout}
              onZoom={background.onZoom}
              onFocal={background.onFocal}
            />
          </div>
        </>
      ) : null}
      {hasImage ? null : (
        <Row label={t("settings.appearance.chat_background.title")}>
          <SecondaryButton
            onClick={() => background.onSource({ kind: "none" })}
            disabled={busy}
            danger
          >
            {t("settings.appearance.chat_background.remove")}
          </SecondaryButton>
          <SecondaryButton
            onClick={() => void background.onChoose()}
            disabled={busy}
          >
            {busy ? (
              <Loader className="size-3.5 animate-spin" aria-hidden />
            ) : null}
            {t("settings.appearance.chat_background.choose")}
          </SecondaryButton>
        </Row>
      )}
      <div
        className={
          hasImage
            ? "xl:col-start-2 xl:row-start-2 xl:border-l xl:border-content/5"
            : undefined
        }
      >
        <CardSection
          title={t("settings.appearance.chat_background.section.application")}
          action={
            <ResetButton
              label={t("settings.appearance.chat_background.restore")}
              ariaLabel={t("settings.appearance.chat_background.restore.aria", {
                section: t(
                  "settings.appearance.chat_background.section.application",
                ),
              })}
              onClick={() => {
                background.onScope(CHAT_BACKGROUND_SCOPE_DEFAULT);
                background.onFixedOnSplit(
                  CHAT_BACKGROUND_FIXED_ON_SPLIT_DEFAULT,
                );
              }}
              disabled={!applicationChanged}
            />
          }
        >
          <Row
            label={t("settings.appearance.chat_background.scope.label")}
            description={t(
              "settings.appearance.chat_background.scope.description",
            )}
          >
            <Segmented
              label={t("settings.appearance.chat_background.scope.selector")}
              value={background.scope}
              options={[
                {
                  value: "empty",
                  label: t("settings.appearance.chat_background.scope.empty"),
                },
                {
                  value: "all",
                  label: t("settings.appearance.chat_background.scope.all"),
                },
              ]}
              onChange={background.onScope}
            />
          </Row>
          <Row
            label={t("settings.appearance.chat_background.fixed_split.label")}
            description={t(
              "settings.appearance.chat_background.fixed_split.description",
            )}
          >
            <Toggle
              label={t(
                "settings.appearance.chat_background.fixed_split.toggle",
              )}
              on={background.fixedOnSplit}
              onChange={background.onFixedOnSplit}
            />
          </Row>
        </CardSection>
      </div>
    </div>
  );
}
