/** Another icon for a button of Microsoft, from the window to the app, and its own one back. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, loadAppBar } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import type { BarLocation } from "../../src/core/ribbon/location";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { asInApp } from "../support/bars";
import { moved, withParts, without } from "../support/drafts";
import { openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const FORM = "Mscrm.Form.cmdkit_lab";
const DELETE = `${FORM}.Delete`;
const STAR = "$webresource:cmdkit_/star.svg";
const image = (file: string) => ({ kind: "image", file });
const of = (id: string) => ({ id, action: null });

const restyling = (action: string, id: string, attributes: string) =>
    `<CustomAction Id="${action}" Location="${id}" Sequence="40"><CommandUIDefinition><Button Id="${id}" ${attributes} ModernImage="Add" /></CommandUIDefinition></CustomAction>`;

async function open(prepare?: (ribbon: OwnRibbon) => OwnRibbon, location: BarLocation = "form") {
    const lab = await openLab(prepare, location);
    const inApp = () => loadAppBar(createFakeDataverseClient(lab.world), LAB, location);
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id);
    return {
        ...lab,
        inApp,
        find,
        iconOf: (id: string) => find(id)?.icon,
        ownIds: () => ownChains(lab.draft(), null).map(({ button }) => button.id),
        /** Publishes the draft and takes it for the state of the environment. */
        publishDraft: async () => {
            expect(lab.state().findings).toEqual({ status: "ready", value: [] });
            const draft = lab.draft();
            expect(await lab.run(lab.own(), draft)).toEqual(PROVEN);
            lab.state().settle(LAB, draft);
            await lab.state().openTable(LAB, location);
        },
    };
}

describe("a button of Microsoft", () => {
    it.each([
        ["a ribbon that also hides buttons", (ribbon: OwnRibbon) => ribbon],
        ["one that hides none", (ribbon: OwnRibbon) => without(ribbon, "cmdkit.lab.HideFlow")],
    ])("gets another icon, stays as it is otherwise, and gets its own one back, in %s", async (_, prepare) => {
        const { state, shown, inApp, xmlOf, changes, iconOf, ownIds, own, draft, publishDraft } = await open(prepare);
        const [before, ids] = [asInApp(shown()), ownIds()];
        state().setImage(of(DELETE), "Add");
        const action = `cmdkit.${DELETE}.Icon`;
        // What Microsoft writes, but for the icon.
        expect(xmlOf(action)).toMatch(
            new RegExp(`^<CustomAction Id="${action}" Location="${DELETE}" Sequence="\\d+"><CommandUIDefinition><Button Id="${DELETE}" `),
        );
        expect(xmlOf(action)).toMatch(/ Command="Mscrm\.DeletePrimaryRecord" LabelText="\$Resources[^"]+" .*ModernImage="Add" \/>/);
        expect(iconOf(DELETE)).toEqual(image("Add"));
        expect(ownIds()).toEqual(ids);
        state().setImage(of(DELETE), STAR);
        expect(changes()).toEqual([{ kind: "CustomAction", id: action }]);
        expect(groupChanges(own(), draft())).toMatchObject([{ button: null, changes: [{ part: { id: action } }] }]);
        const preview = asInApp(shown());
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(preview);

        // Its own one comes from another table as long as it is not published.
        expect(iconOf(DELETE)).toEqual({ kind: "webResource", name: "cmdkit_/star.svg" });
        state().setImage(of(DELETE), null);
        expect(asInApp(shown())).toEqual(before);
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(before);
    });

    it("leaves no change behind when it gets the icon it had", async () => {
        const { state, changes, find } = await open();
        const original = find(DELETE)!.written!.ModernImage!;
        state().setImage(of(DELETE), original);
        expect(changes()).toEqual([]);
        state().setImage(of(DELETE), "Add");
        state().setImage(of(DELETE), original);
        expect(changes()).toEqual([]);
    });

    it("takes the published part again when it gets another icon after all", async () => {
        const { state, changes, iconOf, publishDraft } = await open();
        state().setImage(of(DELETE), "Add");
        await publishDraft();
        state().setImage(of(DELETE), null);
        state().setImage(of(DELETE), "Add");
        expect(changes()).toEqual([]);
        expect(iconOf(DELETE)).toEqual(image("Add"));
    });

    it("says so when nobody knows the icon it gets back", async () => {
        const lab = await open((ribbon) => withParts(ribbon, restyling("own.Restyled", DELETE, 'Command="Mscrm.DeletePrimaryRecord"')));
        const { state, world, inApp, iconOf, publishDraft } = lab;
        const inner = lab.client.getJson.bind(lab.client);
        lab.client.getJson = (url) => (decodeURIComponent(url).includes('"contact"') ? Promise.reject(new Error("503")) : inner(url));
        await state().openTable(LAB, "form");
        state().setImage(of(DELETE), null);
        expect(iconOf(DELETE)).toEqual({ kind: "unknown" });
        await publishDraft();
        expect(iconOf(DELETE)).toEqual(image("Delete"));
        expect(everyControl(await inApp()).find(({ id }) => id === DELETE)).toMatchObject({ icon: image("Delete") });
        expect(JSON.stringify(world.tables.ribbondiffs)).not.toContain("own.Restyled");
    });

    it("is gone when it is hidden, and is back with its own icon", async () => {
        const { state, changes, iconOf, inApp, publishDraft } = await open();
        state().setImage(of(DELETE), "Add");
        await publishDraft();
        state().hide(DELETE);
        await publishDraft();
        expect(everyControl(await inApp()).map(({ id }) => id)).not.toContain(DELETE);
        state().showAgain(DELETE);
        expect(changes()).toHaveLength(1);
        expect(iconOf(DELETE)).toEqual(image("Delete"));
    });

    it("is an own one as soon as more than its icon is another one", async () => {
        const text = 'Command="Mscrm.DeletePrimaryRecord" LabelText';
        const { ownIds } = await open((ribbon) =>
            withParts(
                ribbon,
                restyling("a", DELETE, `${text}="$Resources:Ribbon.Delete"`),
                restyling("b", `${FORM}.Assign`, `${text}="Mine"`),
                restyling("c", `${FORM}.Close`, 'Command="cmdkit.lab.R1.Command"'),
            ),
        );
        expect(ownIds()).toEqual(expect.arrayContaining([`${FORM}.Assign`, `${FORM}.Close`]));
        expect(ownIds()).not.toContain(DELETE);
    });

    it("has its picture as soon as it stands in the place of a deleted own one", async () => {
        const ID = "Mscrm.Form.cmdkit_lab.Permissions.GrantUCI";
        const { state, find } = await open((ribbon) => withParts(ribbon, ...moved(ID)));
        const name = () => {
            const icon = find(ID)?.icon;
            return icon?.kind === "webResource" ? icon.name : "";
        };
        expect(name()).toBe("");
        state().deleteButton({ id: ID, action: `${ID}.CustomAction` });
        await vi.waitFor(() => expect(name()).toMatch(/16_SSF\.svg$/));
        await vi.waitFor(() => expect(state().pictures).toHaveProperty([name()]));
    });
});

describe("an entry in a menu of Microsoft", () => {
    it("gets another icon where its id belongs to, and not in the subgrid, which has the same entry", async () => {
        const ENTRY = "Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll";
        const { state, iconOf, publishDraft } = await open(undefined, "view");
        const original = iconOf(ENTRY);
        state().setImage(of(ENTRY), "Add");
        await publishDraft();
        expect(iconOf(ENTRY)).toEqual(image("Add"));
        await state().selectLocation("subgrid");
        expect(iconOf(ENTRY)).toEqual(original);
    });
});
