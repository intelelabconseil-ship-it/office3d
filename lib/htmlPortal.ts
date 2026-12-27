import type * as React from "react";

/** Portal DOM stable pour les plaques nominatives drei/Html (évite unmount/remount) */
export const htmlPortal: React.RefObject<HTMLElement | null> = { current: null };
