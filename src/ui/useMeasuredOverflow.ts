import { useLayoutEffect, useRef, useState } from "react";

/** Counts the children that did not fit into the first line of a wrapping element. */
export function useMeasuredOverflow<T extends HTMLElement>(content: unknown) {
    const ref = useRef<T>(null);
    const [hidden, setHidden] = useState(0);
    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;
        const measure = () => {
            const children = [...element.children] as HTMLElement[];
            setHidden(children.filter((child) => child.offsetTop > (children[0]?.offsetTop ?? 0)).length);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, [content]);
    return { ref, hidden };
}
