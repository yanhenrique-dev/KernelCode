import { basename } from "../../../shared/lib/paths";
import { lazySurface } from "../../../shared/ui/lazySurface";
import { isImagePath, isVideoPath } from "../../files/model/filePreview";
import { BinaryFileView } from "../../files/ui/BinaryFileView";
import { PageHeader } from "./monoPanelParts";

const FileEditor = lazySurface(async () => {
  const module = await import("../../files/ui/FileEditor");
  return { default: module.FileEditor };
});

/** A changed file, open with its changes over its checkout's list until Back. */
export function MonoChangesViewDiff({
  root,
  path,
  onBack,
}: {
  root: string;
  path: string;
  onBack: () => void;
}) {
  return (
    <>
      <PageHeader title={basename(path)} onBack={onBack} />
      <div className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          {isImagePath(path) || isVideoPath(path) ? (
            <BinaryFileView path={path} cwd={root} visible />
          ) : (
            <FileEditor
              key={path}
              path={path}
              cwd={root}
              showDiff
              active
              onDirtyChange={() => {}}
            />
          )}
        </div>
      </div>
    </>
  );
}
