import type { MouseEvent } from "react";

/** Moves the focus to the panel or row around an element that is about to go away, so the keyboard can go on from there. */
export const focusOutside = (element: Element | null) => element?.parentElement?.closest<HTMLElement>('[tabindex="-1"]')?.focus();

/** For a button that goes away with its click. */
export const focusAround = ({ currentTarget }: MouseEvent) => focusOutside(currentTarget);
