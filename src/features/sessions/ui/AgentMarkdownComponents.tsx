import { useContext, useLayoutEffect } from "react";
import { Block, type BlockProps, type Components } from "streamdown";
import { MarkdownCommit } from "./AgentMarkdownContext";
import { MarkdownCode } from "./AgentMarkdownCode";
import {
  MarkdownImage,
  MarkdownLink,
  MarkdownPictureSource,
} from "./AgentMarkdownLinks";

/**
 * With dir="auto" Streamdown wraps each block in
 * `<div dir="..." style="display: contents">`. WebKit's triple-click then runs
 * past the block to the end of the reply, because a contents box gives the
 * selection no block boundary to stop at (#496). Keep the per-block direction
 * but put it on a real block box; index.css zeroes its margins so spacing still
 * comes from the block inside it.
 */
export function DirectionalBlock({ dir, ...props }: BlockProps) {
  const committed = useContext(MarkdownCommit);
  useLayoutEffect(() => {
    committed?.(props.index, props.content);
  }, [committed, props.index, props.content]);
  // The word-fade plugin marks changed ancestors for Streamdown's memoized
  // elements, so removing its spans can reconcile the existing block.
  // A fade-end key change also tears down nested code/media in lists and can
  // briefly collapse the reply, clamping the transcript's scroll position.
  const block = <Block {...props} />;
  return dir ? (
    <div dir={dir} className="agent-markdown-block">
      {block}
    </div>
  ) : (
    block
  );
}

export const MARKDOWN_COMPONENTS = {
  a: MarkdownLink,
  code: MarkdownCode,
  img: MarkdownImage,
  source: MarkdownPictureSource,
} satisfies Components;
