import type { HarnessId } from "../model/session";

/** The animated mark shown while a turn works. */
export function WorkingMark({
  className = "size-3.5",
  harness: _harness,
}: {
  className?: string;
  harness?: HarnessId;
}) {
  return (
    <svg
      data-kernelcode-working-mark
      aria-hidden="true"
      viewBox="-4 -4 37 37"
      className={`kernelcode-working-mark shrink-0 text-content/80 ${className}`}
    >
      <g className="kernelcode-working-settle">
        <rect
          className="kernelcode-working-top"
          x="9.6"
          y="6.6"
          width="10"
          height="5.37"
          fill="currentColor"
        />
        <rect
          className="kernelcode-working-base"
          x="9.6"
          y="11.97"
          width="10"
          height="10.63"
          fill="currentColor"
          opacity="0.55"
        />
        <path
          className="kernelcode-working-frame"
          fillRule="evenodd"
          d="M20.4 5.8H8.8V23.2H20.4V5.8ZM26.2 29H3V0H26.2V29Z"
          fill="currentColor"
        />
      </g>
    </svg>
  );
}
