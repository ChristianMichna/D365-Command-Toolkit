import type { LocalStore } from "../../core/ports";

/** Forgets everything with the window. Keeps what it gets as text, like the host does. */
export function createFakeLocalStore(): LocalStore {
    const kept = new Map<string, string>();
    return {
        get: (key) => Promise.resolve().then((): unknown => JSON.parse(kept.get(key) ?? "null")),
        set: (key, value) => Promise.resolve().then(() => void kept.set(key, JSON.stringify(value))),
    };
}
