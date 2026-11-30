import { loadLocale, t as translate } from "../../../shared/lib/locale";
import { displayPath } from "../../../shared/lib/paths";

/** Requires reconnecting the project before the user retries submission. */
export class ProjectNotFoundError extends Error {
  constructor(cwd: string) {
    super(
      translate(loadLocale(), "project.location.not_found", {
        path: displayPath(cwd),
      }),
    );
    this.name = "ProjectNotFoundError";
  }
}
