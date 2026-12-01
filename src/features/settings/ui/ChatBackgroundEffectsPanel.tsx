import { useLocale } from "../../../shared/lib/locale";
import {
  CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT,
  CHAT_BACKGROUND_FADE_DEFAULT,
  CHAT_BACKGROUND_OPACITY_MAX,
  CHAT_BACKGROUND_OPACITY_MIN,
  CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT,
  NEW_THREAD_BACKGROUND_EFFECTS,
  newThreadBackgroundEffectDescription,
  newThreadBackgroundEffectLabel,
} from "../model/appearance";
import type { AppearanceSettings } from "./appearanceSettings";
import { ChatBackgroundAdjustControls } from "./ChatBackgroundImageControls";
import { EffectParamsControls } from "./chatBackground/EffectParamsControls";
import { CardSection, ResetButton, Row, Segmented, Slider } from "./controls";
import { settingDomId } from "./settingsContext";
import type { ChatBackgroundCardState } from "./useChatBackgroundCardState";

/** The effects tab: visibility, the effect itself and the composer fade. */
export function ChatBackgroundEffectsPanel({
  background,
  state,
}: {
  background: AppearanceSettings["background"];
  state: ChatBackgroundCardState;
}) {
  const { t } = useLocale();
  const {
    hasImage,
    tab,
    emptyVisibility,
    sessionVisibility,
    composerFade,
    composerChanged,
    visibilityChanged,
  } = state;

  return (
    <div
      id={settingDomId("chat-background-panel-effects")}
      data-setting-id="chat-background-panel-effects"
      role="tabpanel"
      aria-labelledby="chat-background-tab-effects"
      hidden={tab !== "effects"}
    >
      <ChatBackgroundAdjustControls
        adjust={background.adjust}
        onAdjust={background.onAdjust}
        onAdjustStart={background.onAdjustStart}
        onAdjustEnd={background.onAdjustEnd}
      />
      <CardSection
        title={t("settings.appearance.chat_background.section.visibility")}
        action={
          <ResetButton
            label={t("settings.appearance.chat_background.restore")}
            ariaLabel={t("settings.appearance.chat_background.restore.aria", {
              section: t(
                "settings.appearance.chat_background.section.visibility",
              ),
            })}
            onClick={() => {
              background.onEmptyOpacity(
                Math.round(CHAT_BACKGROUND_EMPTY_OPACITY_DEFAULT * 100),
              );
              background.onSessionOpacity(
                Math.round(CHAT_BACKGROUND_SESSION_OPACITY_DEFAULT * 100),
              );
            }}
            disabled={!visibilityChanged}
          />
        }
      >
        <Row
          label={t(
            "settings.appearance.chat_background.empty_visibility.label",
          )}
          description={t(
            "settings.appearance.chat_background.empty_visibility.description",
          )}
        >
          <Slider
            label={t(
              "settings.appearance.chat_background.empty_visibility.slider",
            )}
            value={emptyVisibility}
            display={`${emptyVisibility}%`}
            min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
            max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
            onChange={background.onEmptyOpacity}
            editable
            unit="%"
            valueLabel={t("settings.appearance.chat_background.value", {
              label: t(
                "settings.appearance.chat_background.empty_visibility.label",
              ),
            })}
          />
        </Row>
        <Row
          label={t(
            "settings.appearance.chat_background.session_visibility.label",
          )}
          description={t(
            "settings.appearance.chat_background.session_visibility.description",
          )}
        >
          <Slider
            label={t(
              "settings.appearance.chat_background.session_visibility.slider",
            )}
            value={sessionVisibility}
            display={`${sessionVisibility}%`}
            min={Math.round(CHAT_BACKGROUND_OPACITY_MIN * 100)}
            max={Math.round(CHAT_BACKGROUND_OPACITY_MAX * 100)}
            onChange={background.onSessionOpacity}
            editable
            unit="%"
            valueLabel={t("settings.appearance.chat_background.value", {
              label: t(
                "settings.appearance.chat_background.session_visibility.label",
              ),
            })}
          />
        </Row>
      </CardSection>
      <CardSection
        title={t("settings.appearance.chat_background.section.effect")}
        action={
          <ResetButton
            label={t("settings.appearance.chat_background.restore")}
            ariaLabel={t("settings.appearance.chat_background.restore.aria", {
              section: t("settings.appearance.chat_background.section.effect"),
            })}
            onClick={() => background.onEffect("none")}
            disabled={background.effect === "none"}
          />
        }
      >
        <Row
          label={t("settings.appearance.chat_background.effect.label")}
          description={newThreadBackgroundEffectDescription(
            background.effect,
            t,
          )}
        >
          <Segmented
            label={t("settings.appearance.chat_background.effect.selector")}
            value={background.effect}
            options={NEW_THREAD_BACKGROUND_EFFECTS.filter(
              (effect) =>
                hasImage || effect === "none" || effect === "gradient-blur",
            ).map((effect) => ({
              value: effect,
              label: newThreadBackgroundEffectLabel(effect, t),
            }))}
            onChange={background.onEffect}
            optionIdPrefix="new-thread-background-effect"
          />
        </Row>
        <EffectParamsControls
          effect={background.effect}
          params={background.effectParams}
          onChange={background.onEffectParam}
          onStart={background.onEffectParamStart}
          onEnd={background.onEffectParamEnd}
        />
      </CardSection>
      <CardSection
        title={t("settings.appearance.chat_background.section.composer")}
        action={
          <ResetButton
            label={t("settings.appearance.chat_background.restore")}
            ariaLabel={t("settings.appearance.chat_background.restore.aria", {
              section: t(
                "settings.appearance.chat_background.section.composer",
              ),
            })}
            onClick={() =>
              background.onFade(Math.round(CHAT_BACKGROUND_FADE_DEFAULT * 100))
            }
            disabled={!composerChanged}
          />
        }
      >
        <Row
          label={t("settings.appearance.chat_background.composer_fade.label")}
          description={t(
            "settings.appearance.chat_background.composer_fade.description",
          )}
        >
          <Slider
            label={t(
              "settings.appearance.chat_background.composer_fade.slider",
            )}
            value={composerFade}
            display={`${composerFade}%`}
            min={0}
            max={100}
            onChange={background.onFade}
            editable
            unit="%"
            valueLabel={t("settings.appearance.chat_background.value", {
              label: t(
                "settings.appearance.chat_background.composer_fade.label",
              ),
            })}
          />
        </Row>
      </CardSection>
    </div>
  );
}
