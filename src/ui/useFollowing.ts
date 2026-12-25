import { useState } from "react";

/** A choice of the user that begins with what the draft has, and goes back to that whenever the draft changes, also by an undo. */
export function useFollowing<T extends string | null>(current: T) {
    const [seen, setSeen] = useState(current);
    const [choice, setChoice] = useState(current);
    if (seen !== current) {
        setSeen(current);
        setChoice(current);
    }
    return [seen === current ? choice : current, setChoice] as const;
}
