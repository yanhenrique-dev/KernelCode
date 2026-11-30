import type { ReactNode } from "react";
import type { HarnessId } from "../model/session";

function MonoIcon({
  className,
  children,
  viewBox = "-4 -4 37 37",
}: {
  className: string;
  children: ReactNode;
  viewBox?: string;
}) {
  return (
    <svg
      viewBox={viewBox}
      fill="currentColor"
      aria-hidden
      className={`block ${className}`}
    >
      {children}
    </svg>
  );
}

/** The harness mark is drawn inline so it follows the current text color. */
export function HarnessIcon({
  harness: _harness,
  className = "size-3.5",
}: {
  harness: HarnessId;
  className?: string;
}) {
  return (
    <MonoIcon className={className}>
      <path
        fillRule="evenodd"
        d="M20.4 5.8H8.8V23.2H20.4V5.8ZM26.2 29H3V0H26.2V29Z"
      />
    </MonoIcon>
  );
}
