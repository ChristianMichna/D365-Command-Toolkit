/** What the user wants to see of the tool. It is kept on their computer, for every environment. */
import { createStore } from "zustand/vanilla";
import type { LocalStore } from "../core/ports";
import { messageOf } from "../core/errors";

/** What only shows when the user wants it. Whatever a ribbon holds stays in it either way. */
export const FEATURES = ["languages", "combining", "actions", "trial", "technicalNames", "classicButtons", "noAnswer"] as const;
export type Feature = (typeof FEATURES)[number];

const KEY = "settings";

export interface SettingsState {
    /** "all" also takes in what a later version adds. */
    features: "all" | readonly Feature[];
    /** Why the computer does not keep the choice. */
    failure: string | null;
    load(): Promise<void>;
    show(features: SettingsState["features"]): void;
    toggle(feature: Feature): void;
}

export const isShown = ({ features }: Pick<SettingsState, "features">, feature: Feature) => features === "all" || features.includes(feature);

/** What an older or newer version of the tool has written may name other features. */
function featuresIn(kept: unknown): SettingsState["features"] {
    const features = typeof kept === "object" && kept !== null && "features" in kept ? kept.features : null;
    if (features === "all") return "all";
    return Array.isArray(features) ? FEATURES.filter((feature) => features.includes(feature)) : [];
}

export function createSettingsStore(localStore: LocalStore) {
    let saving = Promise.resolve();
    let isChosen = false;
    return createStore<SettingsState>()((set, get) => ({
        features: [],
        failure: null,
        async load() {
            try {
                const features = featuresIn(await localStore.get(KEY));
                // The user may have been faster.
                if (!isChosen) set({ features });
            } catch (error) {
                if (!isChosen) set({ failure: messageOf(error) });
            }
        },
        show(features) {
            isChosen = true;
            set({ features });
            // One after the other, so that the last choice is the one that stays.
            saving = saving.then(async () => {
                try {
                    await localStore.set(KEY, { features });
                    set({ failure: null });
                } catch (error) {
                    set({ failure: messageOf(error) });
                }
            });
        },
        toggle(feature) {
            const features = FEATURES.filter((each) => isShown(get(), each) !== (each === feature));
            get().show(features.length === FEATURES.length ? "all" : features);
        },
    }));
}
