import type { ReactNode } from "react";
import { useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { loadOpenCodeSseFilter, saveOpenCodeSseFilter } from "../model/prefs";
import { Row, Toggle } from "./controls";

export function OpenCodeSettingsStreamFilterSection(): ReactNode {
  const { t } = useLocale();
  const [sseFilter, setSseFilter] = useState(() => loadOpenCodeSseFilter());
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold">
          {t("settings.opencode.stream_filter.title")}
        </h2>
        <p className="mt-1 text-xs text-content/55">
          {t("settings.opencode.stream_filter.description")}
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
        <Row
          id="opencode-stream-filter"
          label={t("settings.opencode.stream_filter.label")}
          description={t("settings.opencode.stream_filter.row_description")}
          divider={false}
        >
          <Toggle
            label={t("settings.opencode.stream_filter.label")}
            on={sseFilter}
            onChange={(on) => setSseFilter(saveOpenCodeSseFilter(on))}
          />
        </Row>
      </div>
    </section>
  );
}
