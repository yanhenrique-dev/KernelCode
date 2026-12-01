import type { ReactNode } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useSkillsPageActions } from "./SkillsPageActions";
import { SkillsPageCatalog } from "./SkillsPageCatalog";
import {
  useSkillsPageCatalog,
  useSkillsPagePreferences,
} from "./SkillsPageData";
import { SkillsPagePreview } from "./SkillsPagePreview";
import { useSkillsPagePreviewState } from "./SkillsPagePreviewState";

/** Inspect and manage file skills without modifying provider-owned catalogs. */
export function SkillsPage({
  cwd,
  header,
}: {
  cwd: string;
  header?: ReactNode;
}): ReactNode {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const catalog = useSkillsPageCatalog(cwd);
  const { disabledPaths } = useSkillsPagePreferences();
  const actions = useSkillsPageActions({
    cwd,
    disabledPaths,
    t,
    onCreated: catalog.reload,
  });
  const preview = useSkillsPagePreviewState();

  return (
    <div className="@container/skills flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col @3xl/skills:flex-row">
        <div
          ref={lockOverscroll}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-none"
        >
          <SkillsPageCatalog
            header={header}
            cwd={cwd}
            skills={catalog.skills}
            error={catalog.error}
            disabledPaths={disabledPaths}
            filterInput={preview.filterInput}
            previewId={preview.previewId}
            previewOpen={preview.previewOpen}
            previewSkillPath={preview.previewSkill?.path}
            onRefresh={catalog.refresh}
            onPreview={preview.onPreview}
            registerPreviewButton={preview.registerPreviewButton}
            actions={actions}
          />
        </div>
        {preview.previewSkill ? (
          <SkillsPagePreview
            skill={preview.previewSkill}
            previewId={preview.previewId}
            text={preview.previewText}
            error={preview.previewError}
            mode={preview.previewMode}
            onModeChange={preview.setPreviewMode}
            closeRef={preview.closePreview}
            onClose={preview.close}
          />
        ) : null}
      </div>
    </div>
  );
}
