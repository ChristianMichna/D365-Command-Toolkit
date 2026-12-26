import { useEffect, useRef, type ReactNode } from "react";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { PanelToggle } from "./PanelToggle";

/** What the user has selected, beside the chains. As a drawer it lies over them and takes the keyboard with it. */
export function DetailsPanel({ onClose, children }: { /** Null when it always stays. */ onClose: (() => void) | null; children: ReactNode }) {
    const { details: m } = useMessages();
    const panel = useRef<HTMLElement>(null);
    const isDrawer = onClose !== null;
    useEffect(() => {
        // The name of a new button has the focus already.
        if (isDrawer && !panel.current?.contains(document.activeElement)) panel.current?.focus();
    }, [isDrawer]);
    return (
        <aside ref={panel} className={isDrawer ? "panel details drawer" : "panel details"} tabIndex={-1} aria-label={m.title}>
            {onClose ? (
                <button type="button" className="button close" aria-label={m.close} title={m.close} onClick={onClose}>
                    <Icon name="close" />
                </button>
            ) : (
                <PanelToggle panel="details" />
            )}
            {children}
        </aside>
    );
}
