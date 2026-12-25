/** Watches the functions behind a button: when they start, how long they take and what comes out. */
import type { Realm } from "./guard";

export type Outcome = { value: string } | { error: unknown };

export interface Call {
    name: string;
    /** What the app has passed, in short. */
    args: string[];
}

/** Called when the function has ended. One that returns a promise ends with it. */
export type Ended = (outcome: Outcome, ms: number) => void;

const MAX_LENGTH = 200;
const cut = (text: string) => (text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text);

/** A value in one short line. The objects of the app are far too large to show. */
export function describe(value: unknown): string {
    if (typeof value === "string") return cut(JSON.stringify(value));
    if (typeof value === "function") return "function";
    if (typeof value !== "object" || value === null) return String(value);
    if (Array.isArray(value)) return `[${value.length}]`;
    if ("nodeType" in value) return "localName" in value ? `<${String(value.localName)}>` : "document";
    if ("getGrid" in value) return "gridContext";
    if ("getAttribute" in value || ("data" in value && "ui" in value)) return "formContext";
    if ("message" in value && typeof value.message === "string") return cut(value.message);
    try {
        return cut(JSON.stringify(value));
    } catch {
        return "object";
    }
}

const watched = new WeakSet();

type Holder = Record<string, unknown>;

/**
 * Bundlers make functions that can only be read (`get` without `set`), and a script may freeze its object. Then an object that has everything else from
 * the original takes its place.
 */
function put(realm: Realm, steps: readonly string[], value: unknown): void {
    const path = steps.slice(0, -1);
    const last = steps.at(-1);
    const holder = path.reduce<unknown>((at, step) => (at as Holder)[step], realm) as Holder;
    if (last === undefined || Reflect.set(holder, last, value) || !path.length) return;
    put(realm, path, Object.create(holder, { [last]: { value, enumerable: true, configurable: true, writable: true } }));
}

/** Puts a watcher in place of each of the functions the window has by now. `names` are paths such as `Contoso.Order.approve`. */
export function watchFunctions(realm: Realm, names: readonly string[], started: (call: Call) => Ended): void {
    for (const name of new Set(names)) {
        const steps = name.split(".");
        const original = steps.reduce<unknown>((at, step) => (at as Holder | undefined)?.[step], realm);
        if (typeof original !== "function" || watched.has(original)) continue;
        const watcher = new Proxy(original, {
            apply(target, self, args: unknown[]) {
                const ended = started({ name, args: args.map(describe) });
                const start = performance.now();
                const end = (outcome: Outcome) => ended(outcome, performance.now() - start);
                try {
                    const result: unknown = Reflect.apply(target, self, args);
                    if (typeof (result as PromiseLike<unknown> | null | undefined)?.then === "function")
                        void (result as PromiseLike<unknown>).then(
                            (value) => end({ value: describe(value) }),
                            (error: unknown) => end({ error }),
                        );
                    else end({ value: describe(result) });
                    return result;
                } catch (error) {
                    end({ error });
                    throw error;
                }
            },
        });
        watched.add(watcher);
        put(realm, steps, watcher);
    }
}
