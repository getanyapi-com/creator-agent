"use client";

import { createContext, useContext } from "react";
import type { Platform } from "@/data/platform";
import type { CreatorView, VideoView } from "@/data/types";
import type { RevealResult } from "@/lib/reveal";

/** One video on the page the reader can watch, with whose it is and the section it sits in. */
export interface WatchItem {
  video: VideoView;
  /** The creator in the answer whose video this is; null for a pattern video by someone outside it. */
  creator: CreatorView | null;
  heading: string;
  reason: string | null;
  /** The turn of the thread the cover sits in, so a pattern video finds its creator in that turn's answer. */
  turnId?: string;
}

/** The creator a Reveal is for: the same handle on TikTok and Instagram is two creators. */
export interface RevealTarget {
  handle: string;
  platform: Platform;
}

/** What a page that has the watch sidebar offers its covers and tiles. */
export interface WatchApi {
  /** Adds a cover to the page's list of videos; returns how to take it off. */
  register: (id: string, element: HTMLElement, item: WatchItem) => () => void;
  open: (id: string) => void;
  /** The cover whose video is in the sidebar, or null when it is closed. */
  watching: string | null;
  /** What each creator's Reveal gave on this page, by `creatorKey`, shared by the tiles and the sidebar. */
  reveals: Record<string, RevealResult>;
  reveal: (creator: RevealTarget) => void;
}

export const WatchContext = createContext<WatchApi | null>(null);

/** The id of the thread turn around a cover, set by each turn so its covers say which turn they belong to. */
export const WatchTurnContext = createContext<string | null>(null);

/** The page's watch sidebar, or null on a page without one (a cover there links to TikTok instead). */
export function useWatch(): WatchApi | null {
  return useContext(WatchContext);
}

/** Reveal results for the page; only inside a WatchPage. */
export function useWatchReveals(): Pick<WatchApi, "reveals" | "reveal"> {
  const watch = useContext(WatchContext);
  if (watch === null) throw new Error("useWatchReveals is used outside a WatchPage");
  return { reveals: watch.reveals, reveal: watch.reveal };
}
