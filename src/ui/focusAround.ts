import type { MouseEvent } from "react";

/** For a button that goes away with its click: the focus moves to the panel or row around it, so the keyboard can go on from there. */
export const focusAround = ({ currentTarget }: MouseEvent) => currentTarget.parentElement?.closest<HTMLElement>('[tabindex="-1"]')?.focus();
