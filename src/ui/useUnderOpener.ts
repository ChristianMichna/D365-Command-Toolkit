import { useLayoutEffect, useRef } from "react";

/** Puts an open menu under the button that has opened it, as far as there is room. Both stand in the same element. */
export function useUnderOpener<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    useLayoutEffect(() => {
        const menu = ref.current;
        const around = menu?.parentElement;
        const opener = around?.querySelector('[aria-expanded="true"][aria-pressed]');
        if (!menu || !around || !opener) return;
        const wanted = opener.getBoundingClientRect().left - around.getBoundingClientRect().left;
        menu.style.marginLeft = `${Math.max(0, Math.min(wanted, around.clientWidth - menu.scrollWidth))}px`;
    });
    return ref;
}
