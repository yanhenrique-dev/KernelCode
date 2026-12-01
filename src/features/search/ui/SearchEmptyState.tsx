import { Search } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";

const EMPTY_DOT_COLS = 27;
const EMPTY_DOT_ROWS = 19;

export function SearchEmptyState() {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-center justify-center px-6 pb-24">
      <div className="relative mb-2 grid h-48 w-72 place-items-center">
        <div
          className="grid gap-[7px] opacity-[0.14] [mask-image:radial-gradient(ellipse_72%_68%_at_50%_50%,#000_18%,transparent_76%)]"
          style={{
            gridTemplateColumns: `repeat(${EMPTY_DOT_COLS}, minmax(0, 1fr))`,
          }}
        >
          {Array.from(
            { length: EMPTY_DOT_COLS * EMPTY_DOT_ROWS },
            (_, index) => (
              <span
                key={index}
                className="mx-auto size-[3px] rounded-full bg-content"
              />
            ),
          )}
        </div>
        <div className="absolute grid size-14 place-items-center rounded-2xl bg-content/6 backdrop-blur-sm">
          <Search className="size-6 text-content/50" strokeWidth={1.75} aria-hidden />
        </div>
      </div>

      <p className="max-w-xs text-center text-[13px] text-content/45">
        {t("search.empty_hint")}
      </p>
    </div>
  );
}
