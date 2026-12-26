/** Another icon for a button of Microsoft, from the window to the app, and its own one back. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, loadAppData, rawControls, ribbonId, type AppMetadata } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import type { BarLocation } from "../../src/core/ribbon/location";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { element } from "../../src/core/xml/xml";
import { asInApp } from "../support/bars";
import { button as anotherButton, menu, moved, overrides, withParts, without } from "../support/drafts";
import { openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const FORM = "Mscrm.Form.cmdkit_lab";
const DELETE = `${FORM}.Delete`;
const CHECK = "AccessChecker.OpenDialog.cmdkit_lab.Button";
const STAR = "$webresource:cmdkit_/star.svg";
const image = (file: string) => ({ kind: "image", file });

const restyling = (action: string, id: string, attributes: string) =>
    `<CustomAction Id="${action}" Location="${id}" Sequence="40"><CommandUIDefinition><Button Id="${id}" ${attributes} ModernImage="Add" /></CommandUIDefinition></CustomAction>`;

async function open(prepare?: (ribbon: OwnRibbon) => OwnRibbon, location: BarLocation = "form") {
    const lab = await openLab(prepare, location);
    const inApp = () => loadBar(createFakeDataverseClient(lab.world), LAB, location);
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id);
    /** As the window names a button of Microsoft. */
    const of = (id: string) => ({ id, action: null, written: find(id)?.written });
    return {
        ...lab,
        inApp,
        find,
        setIcon: (id: string, image: string | null) => lab.state().setImage(of(id), image),
        /** What the app has of a button, attribute by attribute, but for its icon and whose it is. */
        rawInApp: async (id: string) => {
            const { control } = rawControls(await loadAppData(createFakeDataverseClient(lab.world), LAB.name, location), location).find(
                ({ control: each }) => ribbonId(each.Id) === id,
            )!;
            return { ...control, Id: id, Command: ribbonId(control.Command ?? ""), ModernImage: undefined, SolutionUniqueName: undefined };
        },
        of,
        iconOf: (id: string) => find(id)?.icon,
        ownIds: () => ownChains(lab.draft(), null).map(({ button }) => button.id),
        /** Publishes the draft and takes it for the state of the environment. */
        publishDraft: async (unseen: string[] = []) => {
            expect(lab.state().findings).toEqual({ status: "ready", value: [] });
            const draft = lab.draft();
            const result = await lab.run(lab.own(), draft);
            if (!unseen.length) expect(result).toEqual(PROVEN);
            else expect(result).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [], unseen: unseen.map((id) => ({ id })) } } });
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
        const { shown, inApp, rawInApp, xmlOf, changes, iconOf, ownIds, own, draft, setIcon, publishDraft } = await open(prepare);
        const [before, ids, raw] = [asInApp(shown()), ownIds(), await rawInApp(DELETE)];
        expect(raw).toHaveProperty("ToolTipDescription");
        setIcon(DELETE, "Add");
        const action = `cmdkit.${DELETE}.Icon`;
        expect(xmlOf(action)).toMatch(
            new RegExp(`^<CustomAction Id="${action}" Location="${DELETE}" Sequence="\\d+"><CommandUIDefinition><Button Id="${DELETE}" `),
        );
        expect(iconOf(DELETE)).toEqual(image("Add"));
        expect(ownIds()).toEqual(ids);
        setIcon(DELETE, STAR);
        expect(changes()).toEqual([{ kind: "CustomAction", id: action }]);
        expect(groupChanges(own(), draft())).toMatchObject([{ button: null, changes: [{ part: { id: action } }] }]);
        const preview = asInApp(shown());
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(preview);
        expect(await rawInApp(DELETE)).toEqual(raw);

        // Its own one comes from another table as long as it is not published.
        expect(iconOf(DELETE)).toEqual({ kind: "webResource", name: "cmdkit_/star.svg" });
        setIcon(DELETE, null);
        expect(asInApp(shown())).toEqual(before);
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(before);
    });

    it("leaves no change behind when it gets the icon it had", async () => {
        const { setIcon, changes, find } = await open();
        const original = find(DELETE)!.written!.attributes.ModernImage!;
        setIcon(DELETE, original);
        expect(changes()).toEqual([]);
        setIcon(DELETE, "Add");
        setIcon(DELETE, original);
        expect(changes()).toEqual([]);
    });

    it("takes the published part again when it gets another icon after all", async () => {
        const { setIcon, changes, iconOf, publishDraft } = await open();
        setIcon(DELETE, "Add");
        await publishDraft();
        setIcon(DELETE, null);
        setIcon(DELETE, "Add");
        expect(changes()).toEqual([]);
        expect(iconOf(DELETE)).toEqual(image("Add"));
    });

    it("says so when nobody knows the icon it gets back", async () => {
        const lab = await open((ribbon) => withParts(ribbon, restyling(`own.${DELETE}.Icon`, DELETE, 'Command="Mscrm.DeletePrimaryRecord"')));
        const { state, setIcon, world, inApp, iconOf, publishDraft } = lab;
        const inner = lab.client.getJson.bind(lab.client);
        lab.client.getJson = (url) => (decodeURIComponent(url).includes('"contact"') ? Promise.reject(new Error("503")) : inner(url));
        await state().openTable(LAB, "form");
        setIcon(DELETE, null);
        expect(iconOf(DELETE)).toEqual({ kind: "unknown" });
        await publishDraft();
        expect(iconOf(DELETE)).toEqual(image("Delete"));
        expect(everyControl(await inApp()).find(({ id }) => id === DELETE)).toMatchObject({ icon: image("Delete") });
        expect(JSON.stringify(world.tables.ribbondiffs)).not.toContain(`own.${DELETE}.Icon`);
    });

    it("is gone when it is hidden, and is back with its own icon", async () => {
        const { state, setIcon, changes, iconOf, inApp, publishDraft } = await open();
        setIcon(DELETE, "Add");
        await publishDraft();
        state().hide(DELETE);
        await publishDraft();
        expect(everyControl(await inApp()).map(({ id }) => id)).not.toContain(DELETE);
        state().showAgain(DELETE);
        expect(changes()).toHaveLength(1);
        expect(iconOf(DELETE)).toEqual(image("Delete"));
    });

    it.each([
        ["command", `${FORM}.Save`, "Save", [overrides[1]!]],
        // One company often has the same prefix for all its solutions.
        [
            "text",
            CHECK,
            "Check Access",
            ['<LocLabel Id="AccessChecker.OpenDialog.Button.Label"><Titles><Title description="Check Access" languagecode="1033" /></Titles></LocLabel>'],
        ],
    ])("stays one of others when the ribbon has an own version of its %s", async (_, id, label, own) => {
        const { ownIds, setIcon, find, iconOf, publishDraft, changes } = await open((ribbon) => withParts(ribbon, ...own));
        const original = iconOf(id);
        setIcon(id, "Add");
        expect(ownIds()).not.toContain(id);
        expect(find(id)).toMatchObject({ label, icon: image("Add") });
        await publishDraft();
        setIcon(id, null);
        expect(find(id)).toMatchObject({ label, icon: original });
        expect(changes()).toHaveLength(1);
    });

    it("stays one of others whatever its command is called", async () => {
        const { state, of, ownIds, changes } = await open();
        const button = of(CHECK);
        state().setImage({ ...button, written: element("Button", { ...button.written?.attributes, Command: "cmdkit.base.Check.Command" }) }, "Add");
        expect(ownIds()).not.toContain(CHECK);
        state().setImage(button, null);
        expect(changes()).toEqual([]);
    });

    it("is an own one when another tool has written it", async () => {
        const { ownIds } = await open((ribbon) => withParts(ribbon, restyling("other.Tool", DELETE, 'Command="Mscrm.DeletePrimaryRecord"')));
        expect(ownIds()).toContain(DELETE);
    });

    it("keeps its conditions when somebody has changed its command in the table the original icon comes from", async () => {
        const { state, client, setIcon, iconOf, shown, inApp, publishDraft } = await open();
        setIcon(DELETE, "Add");
        await publishDraft();
        const inner = client.getJson.bind(client);
        client.getJson = async (url) => {
            const answer = (await inner(url)) as { Metadata: string };
            if (!decodeURIComponent(url).includes('"contact"')) return answer;
            const metadata = JSON.parse(answer.Metadata) as AppMetadata;
            Object.assign(metadata.Ribbons![0]!.Commands!.contact!["Mscrm.DeletePrimaryRecord"]!, { SolutionUniqueName: "Active", EnableRules: [] });
            return { Metadata: JSON.stringify(metadata) };
        };
        await state().openTable(LAB, "form");
        setIcon(DELETE, null);
        expect(iconOf(DELETE)).toEqual(image("Delete"));
        const preview = asInApp(shown());
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(preview);
    });

    it("looks like the app will have it when an older state only changes the icon and the current one more", async () => {
        const { state, setIcon, draft, own, shown, inApp, publishDraft } = await open();
        setIcon(DELETE, "Add");
        const older = draft();
        const mine = withParts(own(), restyling("other.Tool", DELETE, 'Command="cmdkit.lab.R1.Command" LabelText="Mine"'));
        state().replaceDraft(mine);
        await publishDraft();
        state().replaceDraft(older);
        const preview = asInApp(shown());
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(preview);
    });

    it("is either hidden or has another icon, whatever comes first", async () => {
        const { state, of, changes, find, own, draft, setIcon } = await open((ribbon) =>
            withParts(
                ribbon,
                `<HideCustomAction HideActionId="other.Hide" Location="${FORM}.Assign" />`,
                restyling(`cmdkit.${FORM}.Assign.Icon`, `${FORM}.Assign`, 'Command="Mscrm.AssignPrimaryRecord"'),
            ),
        );
        // As when a picture comes in after the button was hidden.
        const button = of(DELETE);
        state().hide(DELETE);
        state().setImage(button, "Add");
        expect(changes()).toEqual([{ kind: "HideCustomAction", id: `cmdkit.${DELETE}.Hide` }]);
        expect(find(DELETE)).toMatchObject({ isHidden: true });
        state().undo();

        // Somebody else has left both. Then it is not hidden until the other part goes.
        state().hide(`${FORM}.Assign`);
        expect(draft().parts.filter(({ id }) => id === "other.Hide")).toHaveLength(1);
        expect(find(`${FORM}.Assign`)).toMatchObject({ isHidden: true });
        state().undo();

        // Nobody can keep both changes.
        setIcon(DELETE, "Add");
        const theirs = withParts(own(), `<HideCustomAction HideActionId="their.Hide" Location="${DELETE}" />`);
        expect(state().startFrom(LAB, { base: own(), current: theirs }, "keep")).toBe(false);
        const others = withParts(own(), restyling(`other.${DELETE}.Icon`, DELETE, 'Command="Mscrm.DeletePrimaryRecord"'));
        expect(state().startFrom(LAB, { base: own(), current: others }, "keep")).toBe(false);
        expect(state().startFrom(LAB, { base: own(), current: withParts(own(), ...anotherButton("their.New", "Theirs")) }, "keep")).toBe(true);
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
    const ENTRY = "Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll";
    const MENU = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";

    it("gets another icon where its id belongs to, and not in the subgrid, which has the same entry", async () => {
        const lab = await open(undefined, "view");
        const { state, setIcon, iconOf, publishDraft } = lab;
        const original = iconOf(ENTRY);
        setIcon(ENTRY, "Add");
        await publishDraft();
        expect(iconOf(ENTRY)).toEqual(image("Add"));
        const inner = lab.client.getJson.bind(lab.client);
        lab.client.getJson = (url) => (decodeURIComponent(url).includes('"contact"') ? Promise.reject(new Error("503")) : inner(url));
        await state().selectLocation("subgrid");
        expect(iconOf(ENTRY)).toEqual(original);
        // The one there is as it was, whatever else changes.
        state().hide("Mscrm.SubGrid.cmdkit_lab.ExportToExcel");
        state().replaceDraft(without(lab.draft(), `cmdkit.${ENTRY}`));
        expect(iconOf(ENTRY)).toEqual(original);
    });

    it("leaves alone the own entry with the same id that somebody has put into the subgrid", async () => {
        const OWN_MENU = "Mscrm.SubGrid.cmdkit_lab.ExportToExcel";
        // The way the Ribbon Workbench writes a customized menu: all of it once more, with the same ids.
        const copy = menu("own.Copy", ENTRY)
            .replace(/Location="[^"]*"/, `Location="${OWN_MENU}"`)
            .replaceAll("cmdkit.lab.R1", "cmdkit.lab.V1")
            .replace("own.Copy.Menu", () => OWN_MENU)
            .replace(`own.Copy.${ENTRY}`, () => ENTRY);
        const { state, setIcon, own, draft, find } = await open((ribbon) => withParts(ribbon, copy), "view");
        const entry = { id: ENTRY, action: "own.Copy.CustomAction" };
        state().setText(entry, { attribute: "LabelText", language: null }, "Mine");
        setIcon(ENTRY, "Add");
        expect(find(ENTRY)).toMatchObject({ label: "Static Worksheet", icon: image("Add") });
        expect(ownChains(draft(), null).map(({ button }) => button)).toContainEqual(expect.objectContaining({ ...entry, label: "Mine", location: "subgrid" }));
        const facts = groupChanges(own(), draft()).map((group) => group.facts.map(({ kind, button }) => [kind, button.id]));
        expect(facts).toEqual(expect.arrayContaining([[["text", ENTRY]], []]));
        await state().selectLocation("subgrid");
        expect(find(ENTRY)).toMatchObject({ label: "Mine" });
    });

    it.each(["before", "together"])("goes with its menu and comes back with it, when the icon was published %s", async (order) => {
        const { state, setIcon, iconOf, shown, inApp, publishDraft } = await open(undefined, "view");
        setIcon(ENTRY, "Add");
        if (order === "before") await publishDraft();
        state().hide(MENU);
        // Nobody can see the icon in there, so it does not count as proven.
        await publishDraft(order === "before" ? [] : [`cmdkit.${ENTRY}.Icon`]);
        expect(iconOf(ENTRY)).toEqual(image("Add"));
        // Later ones know nothing of the menu either.
        state().hide("Mscrm.HomepageGrid.cmdkit_lab.Edit");
        await publishDraft();
        state().showAgain(MENU);
        expect(iconOf(ENTRY)).toEqual(image("Add"));
        const preview = asInApp(shown());
        await publishDraft();
        expect(asInApp(await inApp())).toEqual(preview);
    });
});
