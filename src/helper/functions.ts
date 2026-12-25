/** Watches the functions behind a button: when they start, how long they take and what comes out. */
import type { Realm } from "./guard";

export type Outcome = { value: string } | { error: string };

export interface Call {
    name: string;
    /** What the app has passed, in short. */
    args: string[];
    /** Called when the function has ended. One that returns a promise ends with it. */
    ended?: (outcome: Outcome, ms: number) => void;
}

const MAX_LENGTH = 200;
const cut = (text: string) => (text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text);

/** A value in one short line. The objects of the app are far too large to show. */
export function describe(value: unknown): string {
    if (typeof value === "string") return cut(JSON.stringify(value));
    if (typeof value === "function") return "function";
    if (typeof value !== "object" || value === null) return String(value);
    if (Array.isArray(value)) return `[${value.length}]`;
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

/** Puts a watcher in place of each of the functions the window has by now. `names` are paths such as `Contoso.Order.approve`. */
export function watchFunctions(realm: Realm, names: readonly string[], started: (call: Call) => void): void {
    for (const name of names) {
        const steps = name.split(".");
        const last = steps.pop() ?? "";
        const holder = steps.reduce<unknown>((at, step) => (at as Record<string, unknown> | undefined)?.[step], realm) as Record<string, unknown> | undefined;
        const original = holder?.[last];
        if (!holder || typeof original !== "function" || watched.has(original)) continue;
        const watcher = new Proxy(original, {
            apply(target, self, args: unknown[]) {
                const call: Call = { name, args: args.map(describe) };
                started(call);
                const start = performance.now();
                const end = (outcome: Outcome) => call.ended?.(outcome, performance.now() - start);
                try {
                    const result: unknown = Reflect.apply(target, self, args);
                    if (typeof (result as PromiseLike<unknown> | null | undefined)?.then === "function")
                        void (result as PromiseLike<unknown>).then(
                            (value) => end({ value: describe(value) }),
                            (error: unknown) => end({ error: describe(error) }),
                        );
                    else end({ value: describe(result) });
                    return result;
                } catch (error) {
                    end({ error: describe(error) });
                    throw error;
                }
            },
        });
        watched.add(watcher);
        // A script may have locked its own object. Then the function runs unwatched.
        Reflect.set(holder, last, watcher);
    }
}
