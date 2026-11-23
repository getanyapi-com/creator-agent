"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import type { Gaze } from "./mark";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const wantsStill = () => window.matchMedia(REDUCED_MOTION).matches;

/** The gaze from the middle of `element` toward a point: fully turned once the point is past the element's own half width. */
function toward(element: Element, x: number, y: number): Gaze {
  const box = element.getBoundingClientRect();
  const dx = x - (box.left + box.width / 2);
  const dy = y - (box.top + box.height / 2);
  const reach = Math.max(Math.hypot(dx, dy), box.width / 2);
  return { x: dx / reach, y: dy / reach };
}

/**
 * Where the eyes drawn in `ref` look: at the pointer as it moves, and at whatever the visitor focuses, such as the
 * question box while they type. Undefined, so the mark keeps its resting gaze, when `enabled` is false or the
 * visitor asks for reduced motion.
 */
export function useGaze(ref: RefObject<Element | null>, enabled: boolean): Gaze | undefined {
  const [gaze, setGaze] = useState<Gaze | undefined>(undefined);
  // The server cannot know, so it draws the eyes still.
  const still = useSyncExternalStore(subscribeMotion, wantsStill, () => true);

  useEffect(() => {
    if (!enabled || still) return;
    const look = (x: number, y: number) => {
      if (ref.current !== null) setGaze(toward(ref.current, x, y));
    };
    const onPointer = (event: PointerEvent) => look(event.clientX, event.clientY);
    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      const box = event.target.getBoundingClientRect();
      look(box.left + box.width / 2, box.top + box.height / 2);
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("focusin", onFocus);
    };
  }, [enabled, still, ref]);

  return enabled && !still ? gaze : undefined;
}
