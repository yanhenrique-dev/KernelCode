import type { PrContent } from "../../../../features/source-control/model/gitText";
import {
  generateBranchNameWith,
  generateCommitMessageWith,
  generatePrContentWith,
  type HarnessTextGenerator,
} from "../../core/harnessText";
import { generateOpenCodeText } from "./opencodeText";

const generate: HarnessTextGenerator = (input) => generateOpenCodeText(input);

export function generateOpenCodeCommitMessage(
  cwd: string,
  signal?: AbortSignal,
  paths?: readonly string[],
): Promise<string> {
  return generateCommitMessageWith(generate, cwd, signal, paths);
}

export function generateOpenCodePrContent(
  cwd: string,
): Promise<(PrContent & { base: string; head: string }) | null> {
  return generatePrContentWith(generate, cwd);
}

export function generateOpenCodeBranchName(
  cwd: string,
  message: string,
): Promise<string | null> {
  return generateBranchNameWith(generate, cwd, message);
}
