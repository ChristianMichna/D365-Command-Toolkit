/** Taking away what the tool itself has brought into an environment. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createAddedStore } from "../../src/app/addedStore";
import type { Publishing } from "../../src/app/publishStore";
import type { Environment } from "../../src/core/ports";

const CONTOSO: Environment = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function setup() {
    const world = demoWorld();
    world.tables.solutions!.push({ solutionid: "page", uniquename: "cmdkit_open", ismanaged: true });
    const actions = createFakeDataverseActions(world);
    const host = { client: createFakeDataverseClient(world), actions, loadEnvironment: () => Promise.resolve<Environment | null>(CONTOSO), timeLimitMs: 30 };
    const publisher: { publishing: Pick<Publishing, "result"> | null } = { publishing: null };
    const onPageGone = vi.fn();
    const added = createAddedStore(host, { getState: () => publisher as never }, onPageGone).getState;
    await added().load(CONTOSO);
    const remove = actions.remove.bind(actions);
    const removePage = () => added().remove({ id: "page", what: "page" }, CONTOSO);
    const isThere = () => world.tables.solutions!.some(({ uniquename }) => uniquename === "cmdkit_open");
    return { host, publisher, onPageGone, added, remove, removePage, isThere };
}

describe("removing the helper page", () => {
    it("may take longer than any query", async () => {
        const { host, onPageGone, added, remove, removePage } = await setup();
        host.actions.remove = (table, id) => wait(90).then(() => remove(table, id));
        await removePage();
        expect(added()).toMatchObject({ added: { status: "ready", value: [] }, removing: null });
        expect(onPageGone).toHaveBeenCalledOnce();
    });

    it("looks again when the answer got lost on the way", async () => {
        const { host, added, remove, removePage } = await setup();
        host.actions.remove = (table, id) => remove(table, id).then(() => Promise.reject(new Error("504")));
        await removePage();
        expect(added().added).toEqual({ status: "ready", value: [] });
    });

    it("never begins during a publish, also when that has begun a moment ago", async () => {
        const { host, publisher, added, removePage, isThere } = await setup();
        host.loadEnvironment = () => {
            publisher.publishing = { result: null };
            return Promise.resolve(CONTOSO);
        };
        await removePage();
        expect(isThere()).toBe(true);
        expect(added().removing).toBeNull();
    });
});

it("never lists what is in another environment", async () => {
    const { host, added } = await setup();
    host.loadEnvironment = () => Promise.resolve({ ...CONTOSO, url: "https://fabrikam.example" });
    await added().load(CONTOSO);
    expect(added().added).toMatchObject({ status: "failed", reason: "otherEnvironment" });
});
