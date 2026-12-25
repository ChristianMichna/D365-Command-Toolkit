/** Picking a real record for the preview. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { createRecordStore } from "../../src/app/recordStore";
import { createGatedClient } from "../support/gatedClient";

const LAB = { name: "cmdkit_lab" };

function start() {
    const { client, hold } = createGatedClient(createFakeDataverseClient());
    const { getState } = createRecordStore({ client });
    const names = () => {
        const { found } = getState();
        return found.status === "ready" ? found.value.map(({ name }) => name) : found.status;
    };
    return { getState, hold, names };
}

describe("picking a real record", () => {
    it("shows what the user searched for last, however late an earlier answer comes", async () => {
        const { getState, hold, names } = start();
        const answer = hold("'Vorschau 1'");
        const first = getState().find(LAB, "Vorschau 1");
        await getState().find(LAB, "Vorschau 2");
        answer();
        await first;
        expect(names()).toEqual(["Vorschau 2"]);
    });

    it("does not come back to a record the user has left while it was loading", async () => {
        const { getState, hold } = start();
        await getState().find(LAB, "");
        const { found } = getState();
        const [record] = found.status === "ready" ? found.value : [];
        const answer = hold(`cmdkit_labs(${record!.id})`);
        const loading = getState().pick(LAB, record!);
        await vi.waitFor(() => expect(getState().picked).toMatchObject({ name: { name: "Vorschau 1" }, row: { status: "loading" } }));
        getState().leave();
        answer();
        await loading;
        expect(getState().picked).toBeNull();
    });
});
