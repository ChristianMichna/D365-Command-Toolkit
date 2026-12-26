/** How the user has arranged the window. It is kept on their computer, for every environment. */
import { createStore } from "zustand/vanilla";
import type { LocalStore } from "../core/ports";

/** The width or height of every panel in pixels. Without a choice of the user, app.css decides. */
export const PANELS = {
    list: { min: 160, max: 480, usual: 244 },
    details: { min: 240, max: 640, usual: 300 },
    preview: { min: 90, max: 560, usual: 190 },
    changes: { min: 200, max: 560, usual: 272 },
    history: { min: 240, max: 640, usual: 380 },
};
export type PanelName = keyof typeof PANELS;
const NAMES = Object.keys(PANELS) as PanelName[];

const CLOSABLE = ["list", "details", "preview"] as const;
export type ClosablePanel = (typeof CLOSABLE)[number];

const KEY = "layout";
/** Dragging changes a size many times a second. */
const SAVE_DELAY_MS = 400;

type Sizes = Partial<Record<PanelName, number>>;
export interface LayoutState {
    sizes: Sizes;
    /** What the user has put away. */
    closed: readonly ClosablePanel[];
    load(): Promise<void>;
    /** @param size null for the usual one. */
    resize: (panel: PanelName, size: number | null) => void;
    toggle: (panel: ClosablePanel) => void;
}

const within = (panel: PanelName, size: number) => Math.round(Math.max(PANELS[panel].min, Math.min(PANELS[panel].max, size)));

/** What an older or newer version of the tool has written may look different. */
function arrangementIn(kept: unknown): Pick<LayoutState, "sizes" | "closed"> {
    const { sizes, closed } = (typeof kept === "object" && kept !== null ? kept : {}) as Record<string, unknown>;
    const known = (typeof sizes === "object" && sizes !== null ? sizes : {}) as Record<string, unknown>;
    return {
        sizes: Object.fromEntries(
            NAMES.flatMap((panel) => {
                const size = known[panel];
                return typeof size === "number" && Number.isFinite(size) ? [[panel, within(panel, size)]] : [];
            }),
        ),
        closed: Array.isArray(closed) ? CLOSABLE.filter((panel) => closed.includes(panel)) : [],
    };
}

export function createLayoutStore(localStore: LocalStore) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isChosen = false;
    return createStore<LayoutState>()((set, get) => {
        const change = (next: Partial<LayoutState>) => {
            isChosen = true;
            set(next);
            clearTimeout(timer);
            timer = setTimeout(() => {
                const { sizes, closed } = get();
                // It is no loss worth a message when the computer does not keep it.
                localStore.set(KEY, { sizes, closed }).catch(() => {});
            }, SAVE_DELAY_MS);
        };
        return {
            sizes: {},
            closed: [],
            async load() {
                const kept = await localStore.get(KEY).catch(() => null);
                // The user may have been faster.
                if (!isChosen) set(arrangementIn(kept));
            },
            resize(panel, size) {
                change({ sizes: { ...get().sizes, [panel]: size === null ? undefined : within(panel, size) } });
            },
            toggle(panel) {
                const { closed } = get();
                change({ closed: closed.includes(panel) ? closed.filter((each) => each !== panel) : [...closed, panel] });
            },
        };
    });
}
