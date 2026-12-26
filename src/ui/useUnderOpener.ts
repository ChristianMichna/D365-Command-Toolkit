import { useLayoutEffect, useRef } from "react";

/** Puts an open menu under the button that has opened it, as far as there is room. Both stand in the same element. */
export function useUnderOpener<T extends HTMLElement>() {
    const ref = useRef<T>(null);
    useLayoutEffect(() => {
        const menu = ref.current;
        const around = menu?.parentElement;
        const opener = around?.querySelector('[aria-expanded="true"][aria-pressed]');
        if (!menu || !around || !opener) return;
        menu.style.marginLeft = "0";
        const { left, width } = menu.getBoundingClientRect();
        const end = around.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(around).paddingRight || "0");
        menu.style.marginLeft = `${Math.max(0, Math.min(opener.getBoundingClientRect().left, end - width) - left)}px`;
    });
    return ref;
}
