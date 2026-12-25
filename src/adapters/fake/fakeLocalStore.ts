import type { LocalStore } from "../../core/ports";

type Texts = Pick<Storage, "getItem" | "setItem">;

function inMemory(): Texts {
    const kept = new Map<string, string>();
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, text) => void kept.set(key, text) };
}

/**
 * Keeps what it gets as text, like the host does.
 * @param texts Where to. Without it, everything is forgotten with the window.
 */
export const createFakeLocalStore = (texts = inMemory()): LocalStore => ({
    get: (key) => Promise.resolve().then((): unknown => JSON.parse(texts.getItem(key) ?? "null")),
    set: (key, value) => Promise.resolve().then(() => texts.setItem(key, JSON.stringify(value))),
});
