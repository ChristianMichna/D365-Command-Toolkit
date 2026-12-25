import { expect, it } from "vitest";
import { createSettingsStore } from "../../src/app/settingsStore";

/** Answers when the test says so. */
function slowStore(kept: unknown) {
    const waiting: Array<() => void> = [];
    const turn = () => new Promise<void>((resolve) => waiting.push(resolve));
    let value = kept;
    return {
        get: () => turn().then(() => value),
        set: (_key: string, next: unknown) => turn().then(() => void (value = next)),
        /** Lets the newest one that waits go first. */
        async answer() {
            waiting.pop()?.();
            await new Promise((resolve) => setTimeout(resolve));
        },
        kept: () => value,
    };
}

it("goes by what the user has just chosen, also while the computer is slow", async () => {
    const slow = slowStore({ features: "all" });
    const { getState } = createSettingsStore(slow);
    void getState().load();
    getState().toggle("noAnswer");
    await slow.answer();
    expect(getState().features).toEqual(["noAnswer"]);
    getState().show("all");
    getState().show([]);
    for (let turn = 0; turn < 4; turn++) await slow.answer();
    expect(getState().features).toEqual([]);
    expect(slow.kept()).toEqual({ features: [] });
});

it("leaves out what it does not know, and tells when the computer answers with an error", async () => {
    let failure: Error | null = null;
    const answer = <T>(value: T) => (failure ? Promise.reject(failure) : Promise.resolve(value));
    const { getState } = createSettingsStore({ get: () => answer({ features: ["ofTomorrow", "noAnswer"] }), set: () => answer(undefined) });
    await getState().load();
    expect(getState()).toMatchObject({ features: ["noAnswer"], failure: null });
    failure = new Error("Disk full");
    await getState().load();
    expect(getState().failure).toBe("Disk full");
    failure = null;
    getState().show("all");
    await expect.poll(() => getState().failure).toBeNull();
});
