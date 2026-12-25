import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createUploadStore, type UploadHost } from "../../src/app/uploadStore";
import { everyControl } from "../../src/core/ribbon/appBar";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { buttonOf, openLab } from "../support/openLab";
import { LAB } from "../support/publishing";

const NAME = "cmdkit_/icons/a.svg";
const CONTOSO = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const file = (content = '<svg xmlns="http://www.w3.org/2000/svg" />') => new File([content], "a.svg");

/** The window on the lab table, with a way to bring in pictures. */
async function openUploads(change: Partial<UploadHost> = {}) {
    const lab = await openLab();
    const host = { client: lab.client, actions: createFakeDataverseActions(lab.world), loadEnvironment: () => Promise.resolve(CONTOSO), ...change };
    const uploads = createUploadStore(host, { getState: lab.state });
    const upload = (key: string, picture: Pick<File, "name" | "arrayBuffer"> = file()) =>
        uploads.getState().uploadIcon({ ...buttonOf(key), label: key }, picture, CONTOSO);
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

    it("goes nowhere while nobody knows which environment the window was opened for", async () => {
        const { state, uploads, stored } = await openUploads();
        for (const environment of [null, undefined]) {
            await uploads().uploadIcon({ ...buttonOf("R1"), label: "R1" }, file(), environment);
            expect(uploads().upload?.result).toMatchObject({ status: "failed", reason: "otherEnvironment" });
        }
        expect(stored()).toEqual([]);
        expect(state().edits).toBeNull();
    });

    it("must be written in UTF-8, or the app would show other letters", async () => {
        const { uploads, upload, stored } = await openUploads();
        const latin = Uint8Array.from('<svg xmlns="http://www.w3.org/2000/svg"><!-- ü --></svg>', (letter) => letter.charCodeAt(0));
        await upload("R1", new File([latin], "a.svg"));
        expect(uploads().upload?.result).toMatchObject({ status: "failed", reason: "noSvg" });
        expect(stored()).toEqual([]);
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
        await uploads().uploadIcon({ ...buttonOf("R1"), label: "R1" }, file(), CONTOSO);
        expect(uploads().upload?.result).toMatchObject({ reason: "notInSolution", message: `${NAME}: 503` });
        expect(lab.changes()).toEqual([]);
        broken = false;
        await uploads().uploadIcon({ ...buttonOf("R1"), label: "R1" }, file(), CONTOSO);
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

    it("ends that error also when the check is on its way while the picture comes in", async () => {
        const { state, upload, hold } = await openUploads();
        const checking = hold("ribbontabtocommandmaps");
        const picture = hold("$select=name,webresourcetype,content");
        state().setImage(buttonOf("R1"), `$webresource:${NAME}`);
        expect(state().findings.status).toBe("loading");
        // The check has asked for the picture before it is there.
        await expect.poll(() => state().findings.status).toBe("loading");
        const uploading = upload("R2");
        picture();
        await uploading;
        checking();
        await expect.poll(() => state().findings.status).toBe("ready");
        const { findings } = state();
        expect(findings.status === "ready" && findings.value.filter(({ blocks }) => blocks)).toEqual([]);
    });

    it("leaves the buttons of another table alone when the user is there by now", async () => {
        const { state, world, hold, uploads, upload } = await openUploads();
        // It has a button with the same id.
        const same = world.tables.ribbondiffs!.filter(({ diffid }) => String(diffid).startsWith("cmdkit.lab.R1."));
        world.tables.ribbondiffs!.push(...same.map((row) => ({ ...row, entity: "account" })));
        const release = hold(NAME);
        const uploading = upload("R1");
        await state().openTable({ name: "account", displayName: "Account", traits: [] }, "form");
        release();
        await uploading;
        expect(uploads().upload?.result).toEqual({ status: "ready", value: NAME });
        expect(state().edits).toBeNull();
    });

    it("does not take the place of an icon the user has chosen meanwhile", async () => {
        const { state, hold, uploads, upload, iconOfButton } = await openUploads();
        const release = hold(NAME);
        const uploading = upload("R1");
        // One at a time.
        await upload("R2");
        state().setImage(buttonOf("R1"), "Delete");
        release();
        await uploading;
        expect(uploads().upload?.result).toEqual({ status: "ready", value: NAME });
        expect(iconOfButton("R1")).toEqual({ kind: "image", file: "Delete" });
        expect(iconOfButton("R2")).toEqual({ kind: "image", file: "Save" });
        expect(state().edits?.past).toHaveLength(1);
    });

    it("reaches a button of Microsoft also when the user looks at another bar by then", async () => {
        const { state, uploads, shown, xmlOf } = await openUploads();
        const { id, label, written } = everyControl(shown()).find((control) => control.id === "Mscrm.Form.cmdkit_lab.Delete")!;
        const uploading = uploads().uploadIcon({ id, action: null, label, written }, file(), CONTOSO);
        await state().selectLocation("view");
        await uploading;
        expect(xmlOf(`cmdkit.${id}.Icon`)).toContain(`ModernImage="$webresource:${NAME}"`);
    });

    it("shows on every button that named it while it was missing", async () => {
        const MISSING = "cmdkit_/icons/A.svg";
        const { state, world, upload } = await openUploads();
        const button = world.tables.ribbondiffs!.find(({ diffid }) => diffid === buttonOf("R2").action)!;
        button.rdx = String(button.rdx).replace('ModernImage="Save"', () => `ModernImage="$webresource:${MISSING}"`);
        await state().openTable(LAB, "form");
        expect(state().pictures[MISSING]).toBeNull();
        await upload("R1");
        expect(state().pictures[MISSING]).toMatch(/^data:/);
        expect(state().pictures[NAME]).toBe(state().pictures[MISSING]);
    });

    it("does not keep the user waiting when Dataverse does not answer", async () => {
        const { uploads, upload } = await openUploads({
            timeLimitMs: 20,
            actions: { create: () => new Promise(() => {}), execute: () => Promise.resolve({}) },
        });
        await upload("R1");
        expect(uploads().upload?.result).toMatchObject({ status: "failed", reason: "timeLimit" });
    });
});
