import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createUploadStore, type UploadHost } from "../../src/app/uploadStore";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { buttonOf, openLab } from "../support/openLab";

const NAME = "cmdkit_/icons/a.svg";
const CONTOSO = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const file = (content = '<svg xmlns="http://www.w3.org/2000/svg" />') => new File([content], "a.svg");

/** The window on the lab table, with a way to bring in pictures. */
async function openUploads(change: Partial<UploadHost> = {}, prepare?: Parameters<typeof openLab>[0]) {
    const lab = await openLab(prepare);
    const host = { client: lab.client, actions: createFakeDataverseActions(lab.world), loadEnvironment: () => Promise.resolve(CONTOSO), ...change };
    const uploads = createUploadStore(host, { getState: lab.state });
    const upload = (key: string, picture: Pick<File, "name" | "arrayBuffer"> = file()) => uploads.getState().uploadIcon(buttonOf(key), picture, CONTOSO);
    const stored = () => lab.world.tables.webresourceset!.filter(({ name }) => name === NAME);
    const iconOfButton = (key: string) => ownButtons(lab.draft()).find(({ id }) => id === buttonOf(key).id)!.icon;
    return { ...lab, actions: host.actions, uploads: uploads.getState, upload, stored, iconOfButton };
}

describe("a picture from the user's computer", () => {
    it("never goes into another environment than the one of the window", async () => {
        const { uploads, upload, stored, changes } = await openUploads({
            loadEnvironment: () => Promise.resolve({ ...CONTOSO, url: "https://fabrikam.example" }),
        });
        await upload("R1");
        expect(uploads().upload?.result).toMatchObject({ status: "failed", reason: "otherEnvironment" });
        expect(stored()).toEqual([]);
        expect(changes()).toEqual([]);
    });

    it("tells when the file cannot be read", async () => {
        const { uploads, upload, stored } = await openUploads();
        await upload("R1", { name: "a.svg", arrayBuffer: () => Promise.reject(new Error("The file is gone.")) });
        expect(uploads().upload).toMatchObject({ file: "a.svg", result: { status: "failed", message: "The file is gone." } });
        expect(stored()).toEqual([]);
    });

    it("says that it is outside the solution when the second step fails, and the same file once more brings it in", async () => {
        const lab = await openUploads();
        const { actions, world, stored } = lab;
        let broken = true;
        const uploads = createUploadStore(
            {
                client: lab.client,
                actions: { ...actions, execute: (...request) => (broken ? Promise.reject(new Error("503")) : actions.execute(...request)) },
                loadEnvironment: () => Promise.resolve(CONTOSO),
            },
            { getState: lab.state },
        ).getState;
        await uploads().uploadIcon(buttonOf("R1"), file(), CONTOSO);
        expect(uploads().upload?.result).toMatchObject({ reason: "notInSolution", message: `${NAME}: 503` });
        expect(lab.changes()).toEqual([]);
        broken = false;
        await uploads().uploadIcon(buttonOf("R1"), file(), CONTOSO);
        expect(uploads().upload?.result).toEqual({ status: "ready", value: NAME });
        expect(stored()).toHaveLength(1);
        expect(world.tables.solutioncomponents).toContainEqual(expect.objectContaining({ objectid: stored()[0]!.webresourceid }));
    });

    it.each(["R1", "R2"])("ends the error about a missing one, for the button that names it and for others (%s)", async (key) => {
        const { state, upload, iconOfButton } = await openUploads();
        const blocking = () => {
            const { findings } = state();
            return findings.status === "ready" ? findings.value.filter(({ blocks }) => blocks).length : null;
        };
        const before = blocking();
        state().setImage(buttonOf("R1"), `$webresource:${NAME}`);
        await expect.poll(blocking).toBe(before! + 1);
        await upload(key);
        await expect.poll(blocking).toBe(before);
        expect(iconOfButton(key)).toEqual({ kind: "webResource", name: NAME });
        expect(state().pictures[NAME]).toMatch(/^data:/);
    });

    it("leaves the buttons of another table alone when the user is there by now", async () => {
        const { state, hold, uploads, upload } = await openUploads();
        const release = hold(NAME);
        const uploading = upload("R1");
        await state().openTable({ name: "account", displayName: "Account", traits: [] }, "form");
        release();
        await uploading;
        expect(uploads().upload?.result).toEqual({ status: "ready", value: NAME });
        expect(state().edits).toBeNull();
    });
});
