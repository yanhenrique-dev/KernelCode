import { AstraWelcome } from "./AstraWelcome";
import { OpusWelcome } from "./OpusWelcome";
import type { SessionPaneView } from "./useSessionPaneView";
import { GradientBlurBackground } from "../../settings/ui/GradientBlurBackground";

type Props = {
  projectBackground: SessionPaneView["projectBackground"];
  agent: SessionPaneView["agent"];
  globalBackgroundPath: SessionPaneView["globalBackgroundPath"];
  globalBackgroundEffect: SessionPaneView["globalBackgroundEffect"];
  modelWelcome: SessionPaneView["modelWelcome"];
  visible: boolean;
  onDismissWelcome: () => void;
};

/** The chat background layers and the one-shot model welcome animation. */
export function SessionPaneBackdrop({
  projectBackground,
  agent,
  globalBackgroundPath,
  globalBackgroundEffect,
  modelWelcome,
  visible,
  onDismissWelcome,
}: Props) {
  return (
    <>
      <div className="chat-background-layer" aria-hidden>
        <div className="chat-background-adjust" />
      </div>
      {projectBackground?.effect === "gradient-blur" ||
      (!agent &&
        !projectBackground &&
        globalBackgroundPath &&
        globalBackgroundEffect === "gradient-blur") ? (
        <GradientBlurBackground />
      ) : null}
      {modelWelcome && visible ? (
        modelWelcome.kind === "astra" ? (
          <AstraWelcome key={modelWelcome.run} onDone={onDismissWelcome} />
        ) : (
          <OpusWelcome key={modelWelcome.run} onDone={onDismissWelcome} />
        )
      ) : null}
    </>
  );
}
