import { useLocale } from "../../../shared/lib/locale";
import { MarkdownDocumentPreview } from "../../sessions/ui/MarkdownDocumentPreview";

type Props = { text: string };

/** Keep the skill's YAML header readable without interpreting it as Markdown. */
export function SkillDocumentPreview({ text }: Props) {
  const { t } = useLocale();
  return <MarkdownDocumentPreview text={text} metadataLabel={t("skills.preview.metadata")} />;
}
