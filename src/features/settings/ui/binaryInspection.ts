import { t as translate, type Translate } from "../../../shared/lib/locale";
import type { HarnessBinaryInspection } from "../../../integrations/harness/core/child";
import {
  compareSemver,
  MINIMUM_OPENCODE_VERSION,
  parseOpenCodeVersion,
} from "../../../integrations/harness/providers/opencode/opencodeProtocol";
import type { ConfigurableBinaryProvider } from "../../providers/data/providerBinaryPaths";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

/**
 * Version policy for a configured CLI: report the inspection error as-is, then
 * reject an unparsable or too-old OpenCode binary. Pure decision, no React and
 * no bridge call, so it is shared by the inspection and the save confirmation.
 */
export function binaryInspectionError(
  provider: ConfigurableBinaryProvider,
  inspection: HarnessBinaryInspection,
  tr: Translate = enTranslate,
): string | null {
  if (inspection.error) return inspection.error;
  if (provider === "opencode") {
    const version = parseOpenCodeVersion(inspection.version ?? "");
    if (!version) return tr("providers.binary.invalid_version");
    if (compareSemver(version, MINIMUM_OPENCODE_VERSION) < 0) {
      return tr("settings.providers.binary.too_old", {
        version,
        minimum: MINIMUM_OPENCODE_VERSION,
      });
    }
  }
  return null;
}
