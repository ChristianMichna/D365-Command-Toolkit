import { useState } from "react";

/**
 * A choice of the user that begins with what the draft has. Any change of `edited`, the part of the draft it belongs to, brings it back
 * to that, also an undo.
 */
export function useFollowing<T>(current: T, edited: unknown) {
    const now = JSON.stringify(edited);
    const [seen, setSeen] = useState(now);
    const [choice, setChoice] = useState(current);
    if (seen !== now) {
        setSeen(now);
        setChoice(current);
    }
    return [choice, setChoice] as const;
}
