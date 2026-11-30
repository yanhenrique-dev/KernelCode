import type { GeneratedSessionTitle } from "../../../../features/sessions/model/sessionTitle";
import {
  generateSessionTitleWith,
  type HarnessTextGenerator,
} from "../../core/harnessText";
import { generateOpenCodeText } from "./opencodeText";

const generate: HarnessTextGenerator = (input) => generateOpenCodeText(input);

export function generateOpenCodeSessionTitle(input: {
  sessionId: string;
  cwd: string;
  message: string;
}): Promise<GeneratedSessionTitle | null> {
  return generateSessionTitleWith(generate, input);
}
