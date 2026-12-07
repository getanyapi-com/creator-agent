"use client";

import { RemoveThreadProvider } from "@/auth/RemoveThread";
import { useViewState } from "@/dev/useViewState";
import { RevealThreadContext } from "@/lib/reveal";
import { ThreadContent, type ThreadContentProps } from "@/thread/ThreadContent";

/**
 * Renders a thread for the chosen viewer. `isAsker` is the server's word on whether the signed-in
 * account asked this question; the dev bar's Viewer switch overrides it in dev builds.
 */
export function ThreadPage({ isAsker = false, ...props }: Omit<ThreadContentProps, "isAsker"> & { isAsker?: boolean }) {
  const [state] = useViewState();
  return (
    <RevealThreadContext value={props.thread.id}>
      <RemoveThreadProvider threadId={props.thread.id}>
        <ThreadContent {...props} isAsker={state.asker ?? isAsker} />
      </RemoveThreadProvider>
    </RevealThreadContext>
  );
}
