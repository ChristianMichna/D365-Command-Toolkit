import { createContext, use, useEffect, type RefObject } from "react";
import { useStore, type StoreApi } from "zustand";
import { PANELS, type ClosablePanel, type LayoutState, type PanelName } from "../app/layoutStore";

export const LayoutContext = createContext<StoreApi<LayoutState> | null>(null);

export function useLayout<T>(select: (state: LayoutState) => T): T {
    const store = use(LayoutContext);
    if (!store) throw new Error("LayoutContext is missing");
    return useStore(store, select);
}

export const useIsClosed = (panel: ClosablePanel) => useLayout(({ closed }) => closed.includes(panel));

/** Gives app.css the sizes, as `--list-size`. The window need not draw anew while the user drags an edge. */
export function useSizes(store: StoreApi<LayoutState>, root: RefObject<HTMLElement | null>) {
    useEffect(() => {
        const apply = ({ sizes }: LayoutState) => {
            for (const panel of Object.keys(PANELS) as PanelName[]) {
                const size = sizes[panel];
                if (size === undefined) root.current?.style.removeProperty(`--${panel}-size`);
                else root.current?.style.setProperty(`--${panel}-size`, `${size}px`);
            }
        };
        apply(store.getState());
        return store.subscribe(apply);
    }, [store, root]);
}
