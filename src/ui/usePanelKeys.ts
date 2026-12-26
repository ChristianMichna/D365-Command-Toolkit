import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import type { ClosablePanel } from "../app/layoutStore";
import { useLayout } from "./layout";

/** Ctrl+B, Ctrl+J and Ctrl+Alt+B put the panels away and bring them back, as in VS Code (Cmd on a Mac). */
export function usePanelKeys(part: RefObject<HTMLElement | null>, toggle: (panel: ClosablePanel) => void) {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (!(event.ctrlKey || event.metaKey) || event.shiftKey || !part.current || part.current.closest("[hidden]")) return;
        // With Alt a Mac types another letter for B, so its place on the keyboard counts.
        const panel = event.altKey ? (event.code === "KeyB" ? "details" : null) : ({ b: "list", j: "preview" } as const)[event.key.toLowerCase()];
        if (!panel) return;
        event.preventDefault();
        if (!event.repeat) toggle(panel);
    });
    useEffect(() => {
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, []);

    // The keyboard was in what has gone. It goes to the button that brings it back.
    const closed = useLayout((state) => state.closed);
    const before = useRef(closed);
    useEffect(() => {
        const changed = [...closed, ...before.current].find((panel) => closed.includes(panel) !== before.current.includes(panel));
        before.current = closed;
        if (changed && document.activeElement === document.body) part.current?.querySelector<HTMLElement>(`[data-panel="${changed}"]`)?.focus();
    }, [closed, part]);
}
