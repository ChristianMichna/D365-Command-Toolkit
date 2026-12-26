import { useEffect, useEffectEvent, type RefObject } from "react";

/** Something else than the selected has the focus: nobody can tell which of the two the user means. A text field needs the key itself. */
const ELSEWHERE = 'input, textarea, select, [role="separator"], [aria-pressed="false"], aside button, aside a';

/** Runs for the Delete key inside of a part of the window, and while nothing has the focus. In a text field the key deletes text. */
export function useDeleteKey(part: RefObject<HTMLElement | null>, run: () => void) {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        const { key, target, repeat, ctrlKey, shiftKey, altKey, metaKey, defaultPrevented } = event;
        // Whoever holds the key down does not want to lose one after the other.
        if (key !== "Delete" || defaultPrevented || repeat || ctrlKey || shiftKey || altKey || metaKey) return;
        if (!part.current || part.current.closest("[hidden]") || !(target instanceof Element)) return;
        if (target !== document.body && !part.current.contains(target)) return;
        if (!target.closest(ELSEWHERE)) run();
    });
    useEffect(() => {
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);
}
