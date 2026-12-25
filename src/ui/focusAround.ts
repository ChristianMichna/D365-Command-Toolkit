import type { SyntheticEvent } from "react";

/** For a button or form that goes away with its event: the focus moves to the panel or row around it, so the keyboard can go on from there. */
export const focusAround = ({ currentTarget }: SyntheticEvent) => currentTarget.parentElement?.closest<HTMLElement>('[tabindex="-1"]')?.focus();
