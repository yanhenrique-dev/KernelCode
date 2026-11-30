import { defineFlagPref } from "./prefFactory";

export const PACED_REVEAL_KEY = "kernelcode.pacedReveal";

const maskEmails = defineFlagPref({
  key: "kernelcode.maskEmails",
  default: true,
  event: "kernelcode:maskemailschange",
  keepOnWriteFailure: true,
});
const composerAutocorrect = defineFlagPref({
  key: "kernelcode.composerAutocorrect",
  default: true,
  event: "kernelcode:composerautocorrectchange",
  keepOnWriteFailure: true,
});
const messageOutline = defineFlagPref({
  key: "kernelcode.messageOutline",
  default: true,
  event: "kernelcode:messageoutlinechange",
  keepOnWriteFailure: true,
});
const editDiffCounts = defineFlagPref({
  key: "kernelcode.editDiffCounts",
  default: true,
  event: "kernelcode:editdiffcountschange",
  keepOnWriteFailure: true,
});
const railMonosPinned = defineFlagPref({
  key: "kernelcode.railMonosPinned",
  default: false,
  event: "kernelcode:railmonospinnedchange",
  keepOnWriteFailure: true,
});
const pacedReveal = defineFlagPref({
  key: PACED_REVEAL_KEY,
  default: true,
  event: "kernelcode:pacedrevealchange",
  keepOnWriteFailure: true,
});
const htmlPreview = defineFlagPref({
  key: "kernelcode.htmlPreview",
  default: true,
  event: "kernelcode:htmlpreviewchange",
  keepOnWriteFailure: true,
});
export const loadPacedReveal = pacedReveal.load;
export const savePacedReveal = pacedReveal.save;
export const usePacedReveal = pacedReveal.use;

/** Account emails stay blurred until clicked. */
export const saveMaskEmails = maskEmails.save;
export const useMaskEmails = maskEmails.use;

/** Session and mono composers spell check and autocorrect what you type. */
export const saveComposerAutocorrect = composerAutocorrect.save;
export const useComposerAutocorrect = composerAutocorrect.use;

/** The rail of message marks beside the transcript, for jumping between prompts. */
export const saveMessageOutline = messageOutline.save;
export const useMessageOutline = messageOutline.use;

/** Edited files show +added -removed beside their name in the transcript. */
export const saveEditDiffCounts = editDiffCounts.save;
export const useEditDiffCounts = editDiffCounts.use;

/** Monos sit at the top of the icon rail instead of inside the project picker. */
export const saveRailMonosPinned = railMonosPinned.save;
export const useRailMonosPinned = railMonosPinned.use;

/** `.html` files open as rendered pages until this is turned off. */
export const saveHtmlPreview = htmlPreview.save;
export const useHtmlPreview = htmlPreview.use;
