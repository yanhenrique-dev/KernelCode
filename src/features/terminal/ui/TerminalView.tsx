import { Terminal } from "@xterm/xterm";
import { useEffect, useRef } from "react";
import type { TerminalMetaPatch } from "../model/terminalTab";
import {
  attachTerminalClipboard,
  attachTerminalKeyHandler,
  attachTerminalWheelHandler,
} from "./TerminalViewInput";
import {
  createTerminalWebLinksAddon,
  terminalLinkHandler,
} from "./TerminalViewLinks";
import { attachTerminalResize } from "./TerminalViewResize";
import { connectTerminalPty, useTerminalForeground } from "./TerminalViewPty";
import {
  currentTerminalTheme,
  terminalFont,
  watchTerminalScheme,
} from "./TerminalViewTheme";
import "@xterm/xterm/css/xterm.css";

type Props = {
  id: string;
  cwd: string;
  active: boolean;
  onMetaChange?: (patch: TerminalMetaPatch) => void;
};

export function TerminalView({ id, cwd, active, onMetaChange }: Props) {
  const outerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const spawned = useRef(false);
  const applySizeRef = useRef<() => void>(() => {});
  const onMetaChangeRef = useRef(onMetaChange);
  const cwdRef = useRef(cwd);
  const runningProcessRef = useRef<string | null>(null);

  // Latest-value refs: update after commit, never during render. The status
  // poll below must see a new cwd without tearing down its interval.
  useEffect(() => {
    onMetaChangeRef.current = onMetaChange;
    cwdRef.current = cwd;
  });

  useEffect(() => {
    const outer = outerRef.current;
    const host = hostRef.current;
    if (!outer || !host) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: "bar",
      fontFamily: terminalFont(),
      fontSize: 13,
      lineHeight: 1,
      letterSpacing: 0,
      // About 12 bytes per cell, retained for every open terminal.
      scrollback: 2000,
      allowTransparency: true,
      smoothScrollDuration: 0,
      theme: currentTerminalTheme(),
      linkHandler: terminalLinkHandler(),
    });
    term.loadAddon(createTerminalWebLinksAddon());
    term.open(host);
    termRef.current = term;
    let closed = false;

    const detachClipboard = attachTerminalClipboard(term, host);
    attachTerminalKeyHandler(term);

    const pty = connectTerminalPty({
      id,
      term,
      cwd: () => cwdRef.current,
      isClosed: () => closed,
      onSpawned: (value) => {
        spawned.current = value;
      },
      meta: () => onMetaChangeRef.current,
      runningProcess: () => runningProcessRef.current,
    });

    const stopWatchingScheme = watchTerminalScheme(term);
    attachTerminalWheelHandler(term);

    const sizer = attachTerminalResize({
      term,
      host,
      outer,
      isClosed: () => closed,
      isSpawned: () => spawned.current,
      resize: pty.resize,
    });
    applySizeRef.current = sizer.applySize;

    return () => {
      closed = true;
      sizer.dispose();
      applySizeRef.current = () => {};
      detachClipboard();
      stopWatchingScheme();
      pty.dispose();
      term.dispose();
      termRef.current = null;
      spawned.current = false;
    };
  }, [id]);

  // Identity-stable: the callers pass an inline arrow, so depending on the
  // prop itself would tear down and re-arm the poll — and re-fork `ps` — on
  // every parent render.
  useTerminalForeground({
    id,
    enabled: !!onMetaChange,
    spawned,
    runningProcess: runningProcessRef,
    onMetaChange: onMetaChangeRef,
    cwd: cwdRef,
  });

  useEffect(() => {
    if (!active) return;
    applySizeRef.current();
    termRef.current?.focus();
  }, [active]);

  return (
    <div
      ref={outerRef}
      className="kernelcode-terminal flex h-full w-full min-h-0 min-w-0 flex-col"
      onMouseDown={() => termRef.current?.focus()}
    >
      <div
        ref={hostRef}
        className="kernelcode-terminal-host min-h-0 min-w-0 flex-1 overflow-hidden"
      />
    </div>
  );
}
