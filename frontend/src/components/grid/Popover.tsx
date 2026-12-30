import { CSSProperties, ReactNode, RefObject, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";

interface PopoverProps {
  anchorEl: HTMLElement | null;
  popoverRef: RefObject<HTMLDivElement>;
  open: boolean;
  className?: string;
  children: ReactNode;
}

// Renders into document.body via a portal so the popover can float above scroll/clip
// boundaries (e.g. the table's overflow-x:auto container, which — per the CSS overflow
// spec — implicitly clips the Y axis too, not just X) instead of being trapped inside them.
//
// anchorEl must be React state (set from a ref callback), not a plain ref object read via
// `.current`. React commits refs and layout effects bottom-up (children before parents), so
// on the commit where this popover first opens, the anchor is typically an ANCESTOR of this
// component whose own ref hasn't attached yet by the time this effect runs — reading a plain
// ref's `.current` here would see `null` and silently no-op forever, since mutating `.current`
// doesn't change the effect's dependencies to ever re-run it. Tracking the anchor as state
// means the parent's ref callback firing triggers a re-render with a real dependency change,
// so this effect correctly gets a second chance to run once the anchor actually exists.
export default function Popover({ anchorEl, popoverRef, open, className, children }: PopoverProps) {
  const [style, setStyle] = useState<CSSProperties & { "--popover-space"?: string }>({ position: "fixed", visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open || !anchorEl) return;

    function updatePosition() {
      const popover = popoverRef.current;
      if (!popover) return;
      const rect = anchorEl!.getBoundingClientRect();
      const viewportGutter = 8;
      // The visual viewport is what's left once a phone's on-screen keyboard is showing.
      const visibleTop = window.visualViewport?.offsetTop ?? 0;
      const visibleBottom = visibleTop + (window.visualViewport?.height ?? window.innerHeight);
      const spaceBelow = Math.max(visibleBottom - rect.bottom - 4 - viewportGutter, 0);
      const spaceAbove = Math.max(rect.top - visibleTop - 4 - viewportGutter, 0);

      // Measure at full height, without the limit a previous run may have set. It has to be put
      // back by hand, since React won't reapply a value it thinks hasn't changed.
      const previousSpace = popover.style.getPropertyValue("--popover-space");
      popover.style.removeProperty("--popover-space");
      const above = popover.offsetHeight > spaceBelow && spaceAbove > spaceBelow;
      popover.style.setProperty("--popover-space", previousSpace);

      // Clamp against the popover's own rendered width too, not just the anchor's left edge —
      // a trigger near the right edge of the viewport (e.g. a nav menu button) would otherwise
      // let wide popover content overflow off-screen to the right.
      const left = Math.max(
        Math.min(rect.left, window.innerWidth - popover.offsetWidth - viewportGutter),
        viewportGutter
      );
      setStyle({
        position: "fixed",
        left,
        minWidth: rect.width,
        // Opening upwards pins the bottom edge, so a list that shrinks stays next to its input.
        ...(above
          ? { bottom: document.documentElement.clientHeight - rect.top + 4 }
          : { top: rect.bottom + 4 }),
        "--popover-space": `${above ? spaceAbove : spaceBelow}px`,
      });
    }

    function handleScroll(e: Event) {
      // Scrolling the popover's own list doesn't move it.
      if (!popoverRef.current?.contains(e.target as Node)) updatePosition();
    }

    updatePosition();
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("resize", updatePosition);
    window.visualViewport?.addEventListener("scroll", updatePosition);
    return () => {
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("resize", updatePosition);
      window.visualViewport?.removeEventListener("scroll", updatePosition);
    };
  }, [open, anchorEl]);

  if (!open) return null;

  return createPortal(
    <div ref={popoverRef} className={className} style={style}>
      {children}
    </div>,
    document.body
  );
}
