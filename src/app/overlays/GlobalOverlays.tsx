import { FileActionError } from "../../features/files/ui/FileActionError";
import { DialogsHost } from "../../shared/ui/DialogsHost";

type Props = {
  failedProjectRemoval: string[] | null;
  onDismissProjectRemoval: () => void;
  message: string;
};

/** App-wide imperative dialogs and the project-removal failure notice. */
export function GlobalOverlays({
  failedProjectRemoval,
  onDismissProjectRemoval,
  message,
}: Props) {
  return (
    <>
      <DialogsHost />
      {failedProjectRemoval ? (
        <FileActionError
          message={message}
          onDismiss={onDismissProjectRemoval}
        />
      ) : null}
    </>
  );
}
