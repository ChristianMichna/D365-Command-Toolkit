import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { loadOwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { createGatedClient } from "../support/gatedClient";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };
const ACCOUNT = {
    name: "account",
    displayName: "Account",
    traits: ["HasActivities" as const, "IsBusinessProcessEnabled" as const, "IsConnectionsEnabled" as const],
};

function setup(change: (world: FakeWorld) => void = () => {}, timeLimitMs?: number) {
    const world = demoWorld();
    change(world);
    const gated = createGatedClient(createFakeDataverseClient(world));
    const store = createRibbonStore({ client: gated.client, timeLimitMs });
    return { ...gated, world, store, state: store.getState };
}

/** The columns every row of an own ribbon part of the lab table has. */
const OWN = { ismanaged: false, entity: "cmdkit_lab" };

const ready = { status: "ready" };

describe("opening a table", () => {
    it("goes from the solution to its tables", async () => {
        const { state } = setup();
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        expect(solutions.value.map((solution) => solution.displayName)).toEqual(["cmdkit_lab", "Default Solution"]);
        await state().selectSolution(solutions.value[0]!);
        expect(state().tables).toEqual({ status: "ready", value: [LAB] });
    });

    it("closes the open table when the user picks another solution, also while it still loads", async () => {
        const { state, hold } = setup();
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB, "form");
        await state().selectSolution(solutions.value[1]!);
        release();
        await opened;
        expect(state()).toMatchObject({ table: null, own: { status: "idle" }, bar: { status: "idle" } });
    });

    it("shows the own buttons while the bar of the app is still on its way", async () => {
        const { state, hold } = setup();
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(state().own).toMatchObject(ready));
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        expect(
            ownButtons(own.value)
                .map((button) => button.label)
                .slice(0, 3),
        ).toEqual(["Eins & <Zwei>", "Zwei", "Drei"]);
        expect(state().bar).toEqual({ status: "loading" });
        release();
        await opened;
        expect(state().bar).toMatchObject(ready);
    });

    it("loads only the bar the user looks at", async () => {
        const { state, barRequests } = setup();
        await state().openTable(LAB, "form");
        expect(barRequests()).toHaveLength(1);
        expect(decodeURIComponent(barRequests()[0]!)).toContain('"MetadataNames":["Form"]');
        await state().selectLocation("view");
        expect(barRequests()).toHaveLength(2);
        expect(decodeURIComponent(barRequests()[1]!)).toContain('"MetadataNames":["HomePageGrid"]');
    });

    it("shows a bar it has seen before at once and replaces it with the current one", async () => {
        const { state, world, hold } = setup();
        world.tables.appactions = [];
        await state().openTable(LAB, "form");
        await state().openTable(ACCOUNT, "form");
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB, "form");
        expect(state().bar).toMatchObject({ status: "ready", outdated: true, value: { table: "cmdkit_lab" } });
        world.bars.Form = { Ribbons: [{ Layout: { Tabs: { Tab: [] } } }] };
        release();
        await opened;
        expect(state().bar).toMatchObject({ status: "ready", value: { table: "cmdkit_lab", groups: [] } });
        expect(state().bar).not.toHaveProperty("outdated");
    });

    it("remembers the bar it asked for last, even when an older answer comes in later", async () => {
        const world = demoWorld();
        world.tables.appactions = [];
        const fake = createFakeDataverseClient(world);
        const answers: Array<() => void> = [];
        const store = createRibbonStore({
            client: {
                async getJson(url) {
                    const answer = await fake.getJson(url);
                    if (url.startsWith("GetClientMetadata") && url.includes(LAB.name)) await new Promise<void>((resolve) => answers.push(resolve));
                    return answer;
                },
            },
        });
        const older = store.getState().openTable(LAB, "form");
        await vi.waitFor(() => expect(answers).toHaveLength(1));
        world.bars.Form = { Ribbons: [{ Layout: { Tabs: { Tab: [] } } }] };
        const newer = store.getState().openTable(LAB, "form");
        await vi.waitFor(() => expect(answers).toHaveLength(2));
        answers[1]!();
        await newer;
        answers[0]!();
        await older;
        void store.getState().openTable(LAB, "form");
        expect(store.getState().bar).toMatchObject({ status: "ready", value: { groups: [] } });
    });

    it("never shows the new table together with the ribbon of the old one", async () => {
        const { state, store } = setup();
        await state().openTable(LAB, "form");
        store.subscribe(({ table, own, bar }) => {
            if (own.status === "ready") expect(own.value.table).toBe(table?.name);
            if (bar.status === "ready") expect(bar.value.table).toBe(table?.name);
        });
        await state().openTable(ACCOUNT, "form");
        expect(state().own).toMatchObject(ready);
    });

    it("takes only what somebody customized here, not what installed solutions bring", async () => {
        const { state, world } = setup();
        expect(world.tables.ribbondiffs!.map((row) => row.diffid)).toContain("installed.lab");
        await state().openTable(LAB, "form");
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        expect(own.value.parts.map((part) => part.id)).not.toContain("installed.lab");
    });
});

describe("when Dataverse is slow or fails", () => {
    it("gives up on the bar after the time limit and keeps the own buttons", async () => {
        const { state, hold } = setup(undefined, 20);
        hold("GetClientMetadata");
        await state().openTable(LAB, "form");
        expect(state().bar).toEqual({ status: "failed", reason: "timeLimit", message: expect.any(String) as string });
        expect(state().own).toMatchObject(ready);
    });

    it("ignores the late answers of a table the user has left", async () => {
        const { state, hold } = setup();
        const releaseOwn = hold("entity eq 'cmdkit_lab'");
        const releaseBar = hold('"EntityLogicalName":"cmdkit_lab"');
        const first = state().openTable(LAB, "form");
        await state().openTable(ACCOUNT, "form");
        releaseOwn();
        releaseBar();
        await first;
        expect(state().table).toEqual(ACCOUNT);
        expect(state().own).toMatchObject({ status: "ready", value: { table: "account", parts: [] } });
        expect(state().bar).toMatchObject({ status: "ready", value: { table: "account" } });
    });

    it("reads the columns once, and ignores those of a table the user has left", async () => {
        const { state, hold, requests } = setup();
        await state().openTable(LAB, "form");
        const release = hold("LogicalName='cmdkit_lab'");
        const late = state().loadColumns();
        await state().openTable(ACCOUNT, "form");
        release();
        await late;
        expect(state().columns).toEqual({ status: "idle" });
        await Promise.all([state().loadColumns(), state().loadColumns()]);
        await state().loadColumns();
        expect(state().columns).toMatchObject(ready);
        expect(requests.filter((url) => url.includes("StateAttributeMetadata") && url.includes("'account'"))).toHaveLength(1);
    });

    it("never offers the apps of a table the user has left", async () => {
        const { state, hold } = setup();
        await state().openTable(LAB, "form");
        const release = hold("LogicalName eq 'cmdkit_lab'");
        const late = state().loadApps();
        await state().openTable(ACCOUNT, "form");
        release();
        await late;
        expect(state().apps).toEqual({ status: "idle" });
        await state().loadApps();
        expect(state().apps).toMatchObject({ status: "ready", value: expect.arrayContaining([expect.objectContaining({ name: "Sales" })]) as unknown });
    });

    it("ignores the late bar of a location the user has left", async () => {
        const { state, hold } = setup();
        const release = hold('"MetadataNames":["Form"]');
        const first = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(state().own).toMatchObject(ready));
        await state().selectLocation("view");
        release();
        await first;
        expect(state().bar).toMatchObject({ status: "ready", value: { location: "view" } });
    });

    it("does not offer the bar of an earlier table while the next one loads", async () => {
        const { state, hold } = setup();
        await state().openTable(LAB, "form");
        const release = hold("account");
        const next = state().openTable(ACCOUNT, "form");
        expect(state()).toMatchObject({ own: { status: "loading" }, bar: { status: "loading" } });
        release();
        await next;
    });

    it.each([
        ["broken XML", '<CustomAction Id="x">', /ribbon part "bad\.part".*cmdkit_lab/],
        ["a kind of part this tool does not know", '<SurpriseAction Id="x"/>', /SurpriseAction/],
        ["a part without an id", "<CustomAction/>", /bad\.part.*Id/],
    ])("refuses a ribbon with %s instead of dropping the part", async (_what, rdx, message) => {
        const { state } = setup((world) => world.tables.ribbondiffs!.push({ ...OWN, diffid: "bad.part", rdx }));
        await state().openTable(LAB, "form");
        expect(state().own).toEqual({ status: "failed", reason: "unreadable", message: expect.stringMatching(message) as string });
        expect(state().bar).toMatchObject(ready);
    });

    it("keeps the rarer kinds of parts too", async () => {
        const { state } = setup((world) => {
            world.tables.ribbondiffs!.push({ ...OWN, diffid: "a.template", rdx: '<GroupTemplate Id="a.template"><Layout Title="L" /></GroupTemplate>' });
            world.tables.ribbonrules!.push({
                ...OWN,
                ruleid: "a.tab",
                ruledefinition: '<TabDisplayRule TabCommand="a.tab"><PageRule Address="/x" /></TabDisplayRule>',
            });
        });
        await state().openTable(LAB, "form");
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        expect(own.value.parts.map((part) => part.id)).toEqual(expect.arrayContaining(["a.template", "a.tab"]));
    });

    it("reads every page of an answer Dataverse has cut, because parts would be missing", async () => {
        const inOnePage = setup();
        const inPages = setup((world) => (world.pageSize = 5));
        for (const { state } of [inOnePage, inPages]) await state().openTable(LAB, "form");
        expect(inPages.state().own).toEqual(inOnePage.state().own);
        expect(inPages.state().findings).toEqual({ status: "ready", value: [] });
    });

    it("refuses an empty answer instead of taking it as a table without buttons", async () => {
        const store = createRibbonStore({ client: { getJson: () => Promise.resolve({}) } });
        await store.getState().openTable(LAB, "form");
        expect(store.getState().own).toMatchObject({ status: "failed", reason: "incomplete" });
        expect(store.getState().bar).toMatchObject({ status: "failed", reason: "incomplete" });
    });

    it("reports a bar the app data does not hold", async () => {
        const { state } = setup((world) => (world.bars.Form = {}));
        await state().openTable(LAB, "form");
        expect(state().bar).toMatchObject({ status: "failed", reason: "noBar" });
    });
});

describe("the check of the own ribbon", () => {
    it("runs once for the open table, also when the one before answers late", async () => {
        const { store, state, requests, hold } = setup();
        const release = hold("entity eq 'account'");
        const first = state().openTable(ACCOUNT, "form");
        const seen: string[] = [];
        store.subscribe(({ findings }) => seen.push(findings.status));
        await state().openTable(LAB, "form");
        release();
        await first;
        expect(seen.filter((status, index) => status !== seen[index - 1])).toEqual(["idle", "loading", "ready"]);
        expect(requests.filter((url) => url.startsWith("ribbontabtocommandmaps") && url.includes(LAB.name))).toHaveLength(1);
    });

    it("never shows what it found in a table the user has left", async () => {
        const { state, requests, hold } = setup();
        const release = hold("ribbontabtocommandmaps");
        const checking = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(requests.some((url) => url.startsWith("ribbontabtocommandmaps"))).toBe(true));
        const releaseNext = hold("entity eq 'account'");
        const next = state().openTable(ACCOUNT, "form");
        release();
        await checking;
        expect(state().findings).toEqual({ status: "idle" });
        releaseNext();
        await next;
    });
});

describe("the check of a ribbon whose solution the user has left", () => {
    it("never shows what it found", async () => {
        const { state, requests, hold } = setup();
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        const release = hold("ribbontabtocommandmaps");
        const checking = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(requests.some((url) => url.startsWith("ribbontabtocommandmaps"))).toBe(true));
        await state().selectSolution(solutions.value[0]!);
        release();
        await checking;
        expect(state().findings).toEqual({ status: "idle" });
    });
});

describe("names of tables", () => {
    it("puts the table's name into Microsoft's texts to the letter", async () => {
        const { state } = setup();
        await state().openTable({ ...LAB, displayName: "Cost $& Rate" }, "form");
        expect(JSON.stringify(state().bar)).toContain("Close Cost $& Rate");
    });

    it("uses the logical name of a table without a display name", async () => {
        const { state } = setup(({ tables }) => {
            const unnamed = tables.EntityDefinitions!.find((table) => table.LogicalName === "adx_invitation_invitecontacts")!;
            tables.solutioncomponents!.push({ ...tables.solutioncomponents![0], objectid: unnamed.MetadataId });
        });
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        await state().selectSolution(solutions.value[0]!);
        expect(state().tables).toMatchObject({
            value: [{ name: "adx_invitation_invitecontacts", displayName: "adx_invitation_invitecontacts", traits: [] }, LAB],
        });
    });
});

describe("own buttons", () => {
    const added = (id: string, location: string, content: string) => ({
        ...OWN,
        diffid: id,
        rdx: `<CustomAction Id="${id}" Location="${location}" Sequence="5"><CommandUIDefinition>${content}</CommandUIDefinition></CustomAction>`,
    });
    const buttonsWith = async (...rows: Array<ReturnType<typeof added>>) => {
        const { state } = setup(({ tables }) => Object.assign(tables, { ribbondiffs: rows, appactions: [], appactionrules: [] }));
        await state().openTable(LAB, "form");
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        return ownButtons(own.value);
    };

    it("finds a button inside an own group on the form", async () => {
        const buttons = await buttonsWith(
            added("a.group", "Mscrm.Form.cmdkit_lab.MainTab.Groups._children", '<Group Id="a.Group" Command="c"><Controls Id="a.Group.Controls" /></Group>'),
            added("a.button", "a.Group.Controls._children", '<Button Id="a.Button" Command="c" LabelText="Hello" />'),
        );
        expect(buttons).toEqual([
            {
                id: "a.Button",
                action: "a.button",
                label: "Hello",
                command: "c",
                location: "form",
                sequence: null,
                list: "a.Group.Controls",
                isInline: false,
                canBeEntry: true,
                menu: null,
                icon: { kind: "image", file: "Puzzle" },
            },
        ]);
    });

    it("lists a menu and its entries, and every other kind of control", async () => {
        const buttons = await buttonsWith(
            added(
                "a.menu",
                "Mscrm.SubGrid.cmdkit_lab.MainTab.Actions.Controls._children",
                '<FlyoutAnchor Id="a.Menu" Sequence="1"><Menu Id="m"><MenuSection Id="s"><Controls Id="k"><Button Id="a.Entry" Command="c" /></Controls></MenuSection></Menu></FlyoutAnchor>',
            ),
            added("a.check", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Actions.Controls._children", '<CheckBox Id="a.Check" Command="c" Sequence="2" />'),
        );
        expect(buttons.map(({ id, location, command, list, menu }) => [id, location, command, list, menu])).toEqual([
            ["a.Menu", "subgrid", null, "Mscrm.SubGrid.cmdkit_lab.MainTab.Actions.Controls", ["k"]],
            ["a.Entry", "subgrid", "c", "k", null],
            ["a.Check", "view", "c", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Actions.Controls", null],
        ]);
    });

    it("names a button after its label when the label has no text", async () => {
        const buttons = await buttonsWith(
            added("a.button", "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children", '<Button Id="a.Button" LabelText="$LocLabels:a.Label" />'),
            { ...OWN, diffid: "a.Label", rdx: '<LocLabel Id="a.Label"><Titles /></LocLabel>' },
        );
        expect(buttons).toMatchObject([{ label: "a.Label" }]);
    });

    it("does not hang on a group that names itself as its place", async () => {
        const buttons = await buttonsWith(
            added("a.loop", "a.Loop._children", '<Group Id="a.Loop"><Controls Id="x"><Button Id="a.Button" /></Controls></Group>'),
        );
        expect(buttons).toMatchObject([{ id: "a.Button", location: null }]);
    });
});

describe("the pictures of the buttons", () => {
    const STAR = "cmdkit_/star.svg";
    // The check asks for web resources too, with what they depend on.
    const isForPictures = (url: string) => url.startsWith("webresourceset") && !url.includes("dependencyxml");
    const asksFor = (requests: string[], name: string) => requests.filter((url) => isForPictures(url) && decodeURIComponent(url).includes(name));

    it("are read only for the open place, and once", async () => {
        const { state, requests } = setup();
        await state().openTable(LAB, "view");
        expect(asksFor(requests, STAR)).toHaveLength(0);
        await state().selectLocation("form");
        await state().selectLocation("view");
        await state().selectLocation("form");
        expect(asksFor(requests, STAR)).toHaveLength(1);
        await state().openTable(LAB, "form");
        expect(asksFor(requests, STAR)).toHaveLength(2);
    });

    it("do not wait for the bar when a table opens", async () => {
        const { state, hold } = setup();
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(state().pictures[STAR]).toMatch(/^data:/));
        expect(state().bar.status).toBe("loading");
        release();
        await opened;
    });

    it("do not wait for the bar when the place changes", async () => {
        const { state, hold } = setup();
        await state().openTable(LAB, "view");
        const release = hold("GetClientMetadata");
        const moved = state().selectLocation("form");
        await vi.waitFor(() => expect(state().pictures[STAR]).toMatch(/^data:/));
        expect(state().bar.status).toBe("loading");
        release();
        await moved;
    });

    it("are read for the entries of Microsoft's menus as well, because the preview opens them", async () => {
        const { state, requests } = setup((world) => {
            world.bars.HomePageGrid = JSON.parse(
                JSON.stringify(world.bars.HomePageGrid, (_, value: unknown) =>
                    value && typeof value === "object" && "Id" in value && String(value.Id).endsWith(".ExportToExcelOnline")
                        ? { ...value, ModernImage: "$webresource:cmdkit_/entry.svg" }
                        : value,
                ),
            );
        });
        await state().openTable(LAB, "view");
        expect(asksFor(requests, "cmdkit_/entry.svg")).toHaveLength(1);
    });

    it("are read for another state of the ribbon when the user looks at it", async () => {
        const { state } = setup((world) => {
            world.tables.ribbondiffs = world.tables.ribbondiffs!.filter(({ diffid }) => diffid !== "cmdkit.lab.R3.CustomAction");
            world.tables.appactions = [];
            world.bars.Form = { Ribbons: [{ Layout: { Tabs: { Tab: [] } } }] };
        });
        await state().openTable(LAB, "form");
        expect(state().pictures[STAR]).toBeUndefined();
        await state().loadPicturesOf(await loadOwnRibbon(createFakeDataverseClient(demoWorld()), LAB.name));
        expect(state().pictures[STAR]).toMatch(/^data:/);
    });

    it("include own buttons whose place only the bar would tell", async () => {
        const { state } = setup((world) => {
            for (const row of world.tables.ribbondiffs!)
                if (row.diffid === "cmdkit.lab.R3.CustomAction")
                    row.rdx = String(row.rdx).replace(/Location="[^"]*"/, 'Location="other.solution.Menu.Controls._children"');
            world.bars.Form = { Ribbons: [{ Layout: { Tabs: { Tab: [] } } }] };
        });
        await state().openTable(LAB, "form");
        expect(state().pictures[STAR]).toMatch(/^data:/);
    });

    it("are tried again after a failure, and stay when reading them again fails", async () => {
        const fake = createFakeDataverseClient();
        let broken = true;
        const { getState: state } = createRibbonStore({
            client: { getJson: (url) => (broken && url.startsWith("webresourceset") ? Promise.reject(new Error("503")) : fake.getJson(url)) },
        });
        await state().openTable(LAB, "form");
        expect(state().pictures[STAR]).toBeNull();
        broken = false;
        await state().selectLocation("form");
        expect(state().pictures[STAR]).toMatch(/^data:/);
        broken = true;
        await state().openTable(LAB, "form");
        expect(state().pictures[STAR]).toMatch(/^data:/);
    });

    it("stay the newest when an older answer arrives later", async () => {
        const world = demoWorld();
        const fake = createFakeDataverseClient(world);
        const late: Array<() => void> = [];
        const { getState: state } = createRibbonStore({
            client: {
                async getJson(url) {
                    const answer = await fake.getJson(url);
                    if (url.startsWith("webresourceset") && !late.length) await new Promise<void>((resolve) => late.push(resolve));
                    return answer;
                },
            },
        });
        const first = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(late).toHaveLength(1));
        world.tables.webresourceset!.find((row) => row.name === STAR)!.content = btoa("<svg>new</svg>");
        await state().openTable(LAB, "form");
        const newest = state().pictures[STAR];
        late[0]!();
        await first;
        expect(newest).toContain(btoa("<svg>new</svg>"));
        expect(state().pictures[STAR]).toBe(newest);
    });

    it("arrive for a list of them although a publish ends meanwhile", async () => {
        const { state, hold } = setup();
        await state().openTable(LAB, "view");
        const release = hold("cmdkit_/check.svg");
        const loaded = state().loadPictures(["cmdkit_/check.svg"]);
        const { own } = state();
        if (own.status === "ready") state().settle(LAB, own.value);
        release();
        await loaded;
        expect(state().pictures["cmdkit_/check.svg"]).toMatch(/^data:/);
    });

    it("are all there when they are many, and one failed request marks only its own", async () => {
        const names = Array.from({ length: 60 }, (_, index) => `many_/${index}.svg`);
        const world = demoWorld();
        world.tables.webresourceset!.push(...names.map((name) => ({ name, webresourcetype: 11, content: btoa("<svg />") })));
        const fake = createFakeDataverseClient(world);
        let broken = "many_/59.svg";
        const { getState: state } = createRibbonStore({
            client: { getJson: (url) => (broken && decodeURIComponent(url).includes(broken) ? Promise.reject(new Error("503")) : fake.getJson(url)) },
        });
        const missing = () => names.filter((name) => !state().pictures[name]);
        await state().loadPictures(names);
        expect(missing()).toEqual(names.slice(50));
        broken = "";
        await state().loadPictures(names);
        expect(missing()).toEqual([]);
    });
});
