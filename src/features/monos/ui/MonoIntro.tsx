import { useLocale } from "../../../shared/lib/locale";
import { playCue } from "../../settings/model/sounds";

type Props = {
  /** Creates the first Mono and opens it. */
  onCreate: () => void;
  /** Turns Monos off, as Settings › Monos › Show monos does. */
  onHide: () => void;
};

/**
 * A single quiet row where the rail's Monos will live. The invitation used to
 * carry a mascot stage and a full-width button, which competed with the
 * composer for the eye on an empty project.
 */
export function MonoIntroCard({ onCreate, onHide }: Props) {
  const { t } = useLocale();

  return (
    <section
      aria-label={t("mono.intro.meet")}
      data-mono-intro
      className="mx-2 mb-1.5 flex items-center gap-1 rounded-lg bg-content/[0.03] py-1 pl-2.5 pr-1"
    >
      <h3 className="min-w-0 flex-1 truncate text-[12px] font-medium text-content/65">
        {t("mono.intro.label")}
      </h3>
      <button
        type="button"
        onClick={onCreate}
        className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-medium text-accent hover:bg-content/10"
      >
        + {t("mono.intro.create")}
      </button>
      <button
        type="button"
        onClick={() => {
          onHide();
          playCue("switch");
        }}
        className="shrink-0 rounded-md px-1.5 py-1 text-[11px] text-content/40 hover:bg-content/10 hover:text-content/70"
      >
        {t("mono.intro.hide")}
      </button>
    </section>
  );
}
