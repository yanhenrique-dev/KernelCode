import { useEffect, useState } from "react";

/**
 * Whether the transcript's task card has left the visible scroll area.
 * The card itself stays the source of truth; this only decides when the
 * composer needs a compact reminder.
 */
export function useTaskListDock(args: {
  blockId: string | undefined;
  scope: HTMLDivElement | null;
  scroller: HTMLDivElement | null;
}): boolean {
  const { blockId, scope, scroller } = args;
  const [outside, setOutside] = useState(false);

  useEffect(() => {
    if (!blockId || !scroller) {
      setOutside(false);
      return;
    }

    let frame = 0;

    const findCard = () =>
      Array.from(
        scope?.querySelectorAll<HTMLElement>("[data-task-list-block]") ?? [],
      ).find((element) => element.dataset.taskListBlock === blockId);

    const measure = () => {
      frame = 0;
      const card = findCard();
      if (!card) {
        // The virtualizer dropped the card: it cannot be on screen.
        setOutside(true);
        return;
      }
      const cardRect = card.getBoundingClientRect();
      const scrollRect = scroller.getBoundingClientRect();
      setOutside(
        cardRect.bottom < scrollRect.top || cardRect.top > scrollRect.bottom,
      );
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    scroller.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    const observer = new IntersectionObserver(schedule, {
      root: scroller,
      threshold: 0,
    });
    const card = findCard();
    if (card) observer.observe(card);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      scroller.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [blockId, scope, scroller]);

  return outside;
}
