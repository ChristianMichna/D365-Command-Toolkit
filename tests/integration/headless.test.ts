/** What an AI gets: the entry PPTB calls, with the objects of the host on globalThis, and the contract declared for it (pptb.config.json). */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import type { PlanReport } from "../../src/core/agent/checkPlan";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { breakDraft, call, connect, disconnect, leaveDraft, logs, read, resultOf, store, withoutBar } from "../support/agent";
import { button, edited, menu, placedIn, withParts } from "../support/drafts";
import { LAB } from "../support/publishing";

const { invocation, agents } = JSON.parse(readFileSync("pptb.config.json", "utf8")) as {
    invocation: Record<"prefill" | "returnTopic", { properties: Record<string, { enum?: string[]; description: string }> }>;
    agents: { headlessEntry: string; executionModes: string[] };
};

afterEach(disconnect);

describe("an AI and the open draft of the user", () => {
    const R3 = "cmdkit.lab.R3.Button";
    const renamed = (ribbon: OwnRibbon) => withParts(edited(ribbon, "cmdkit.lab.R3.Label", "Drei", "Three"), ...button("own.New", "Fresh"));
    const labelIn = ({ ownButtons }: Awaited<ReturnType<typeof read>>) => ownButtons.find(({ id }) => id === R3)!.label;

    it("reads the buttons as the user has them now, what is different from the published ones, and those as well", async () => {
        const world = connect();
        const before = await read({ table: "cmdkit_lab" });
        expect(before.draft).toBeUndefined();
        await leaveDraft(world, renamed);
        const now = await read({ table: "cmdkit_lab" });
        expect(labelIn(now)).toBe("Three");
        expect(now.bar!.map(({ label }) => label)).toContain("Fresh");
        expect(now.draft).toEqual({
            savedAt: expect.stringMatching(/^\d{4}-/) as string,
            changes: [
                ...["CustomAction", "CommandDefinition", "EnableRule", "LocLabel"].map((kind) => ({
                    button: "own.New.Button",
                    part: { kind, id: expect.stringMatching(/^own\.New\./) as string },
                    change: "added",
                })),
                { button: R3, part: { kind: "LocLabel", id: "cmdkit.lab.R3.Label" }, change: "changed" },
            ],
        });
        const published = await read({ table: "cmdkit_lab", published: true });
        expect(labelIn(published)).toBe("Drei");
        // Both make up the state a plan is for.
        expect(published.version).toBe(now.version);
        expect(now.version).not.toBe(before.version);
    });

    it("has a plan checked that builds on the draft, and only for this one", async () => {
        const world = connect();
        const stale = await read({ table: "cmdkit_lab" });
        await leaveDraft(world, renamed);
        const { version } = await read({ table: "cmdkit_lab" });
        const changes = [{ do: "moveButton", button: "own.New.Button", place: { before: R3 } }];
        const plan = { action: "check", solution: "cmdkit_lab", table: "cmdkit_lab", changes };
        const report = (await resultOf({ ...plan, version })) as PlanReport;
        if (!report.valid) throw new Error(JSON.stringify(report.problems));
        const labels = report.after.bar!.map(({ label }) => label);
        expect(labels[labels.indexOf("Fresh") + 1]).toBe("Three");
        expect(await call({ ...plan, version: stale.version })).toMatchObject({ status: "error", error: expect.stringMatching(/read again/) as string });
        await leaveDraft(world, (ribbon) => ribbon);
        expect(await call({ ...plan, version })).toMatchObject({ status: "error", error: expect.stringMatching(/read again/) as string });
    });

    it("goes on from what others have published since, as long as the draft fits", async () => {
        const world = connect();
        await leaveDraft(world, renamed);
        const publish = (key: string, from: string, to: string) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === `cmdkit.lab.${key}.Label`)!;
            row.rdx = String(row.rdx).replace(from, to);
        };
        publish("R2", "Zwei", "Two");
        const both = await read({ table: "cmdkit_lab" });
        expect(both.ownButtons.map(({ label }) => label)).toEqual(expect.arrayContaining(["Two", "Three"]));
        publish("R3", "Drei", "Trois");
        const problem = expect.stringMatching(/^The user has a draft .* does not fit .* open the table in the window/) as string;
        const apart = await read({ table: "cmdkit_lab" });
        expect([labelIn(apart), apart.draft]).toEqual(["Trois", { problem }]);
        const plan = { action: "check", solution: "cmdkit_lab", table: "cmdkit_lab", changes: [{ do: "deleteButton", button: R3 }] };
        expect(await call({ ...plan, version: apart.version })).toMatchObject({ status: "error", error: problem });
    });

    it("tells when the draft cannot be read", async () => {
        connect();
        await breakDraft();
        const { draft, version } = await read({ table: "cmdkit_lab" });
        const problem = expect.stringMatching(/^The draft of the user cannot be read/) as string;
        expect(draft).toEqual({ problem });
        const plan = { action: "check", solution: "cmdkit_lab", table: "cmdkit_lab", changes: [{ do: "deleteButton", button: R3 }] };
        expect(await call({ ...plan, version })).toMatchObject({ status: "error", error: problem });
    });
});

describe("an AI that reads", () => {
    it("finds its way from the solutions over their tables", async () => {
        connect();
        expect(await call({ action: "read" })).toMatchObject({
            status: "success",
            result: { solutions: [{ name: "cmdkit_lab", displayName: "cmdkit_lab" }, { name: "Default" }] },
        });
        const answer = await call({ action: "read", solution: "cmdkit_lab" });
        expect(answer).toEqual({ status: "success", result: { solution: "cmdkit_lab", tables: [{ name: "cmdkit_lab", displayName: "Command Lab" }] } });
    });

    it("gets every own button with its texts, its conditions and what a click does", async () => {
        connect();
        const { ownButtons } = await read({ table: "cmdkit_lab", bar: "form" });
        expect(ownButtons.find(({ id }) => id === "cmdkit.lab.R3.Button")).toEqual({
            bar: "form",
            click: [
                {
                    functionName: "cmdkit.hello",
                    kind: "javascript",
                    library: "cmdkit_/lab.js",
                    parameters: [
                        {
                            element: "CrmParameter",
                            value: "PrimaryControl",
                        },
                    ],
                },
            ],
            conditions: [
                {
                    checks: [
                        {
                            functionName: "cmdkit.canRun",
                            inverted: false,
                            kind: "javascript",
                            library: "cmdkit_/lab.js",
                            orUnknown: false,
                        },
                    ],
                    demand: {
                        functionName: "cmdkit.canRun",
                        inverted: false,
                        kind: "javascript",
                        library: "cmdkit_/lab.js",
                        orUnknown: false,
                        parameters: [{ element: "CrmParameter", value: "PrimaryControl" }],
                    },
                    id: "cmdkit.lab.R3.Enable",
                    sharedWith: [],
                    type: "enable",
                },
            ],
            icon: "$webresource:cmdkit_/star.svg",
            id: "cmdkit.lab.R3.Button",
            inApp: true,
            list: "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls",
            inMenus: [],
            isMenu: false,
            isOwnVersion: false,
            label: "Drei",
            command: { id: "cmdkit.lab.R3.Command", isOwn: true },
            texts: {
                label: [{ language: "1033", text: "Drei" }],
                tooltipTitle: [{ language: null, text: "Drei" }],
                tooltip: [{ language: null, text: "Drei" }],
            },
        });
        // Those of the other bars belong to other questions.
        expect(new Set(ownButtons.map(({ bar }) => bar))).toEqual(new Set(["form"]));
    });

    it("gets the whole bar in the order of the app, with menus and hidden buttons", async () => {
        connect();
        const { bar, hidden } = await read({ table: "cmdkit_lab", bar: "view" });
        const labels = bar!.map(({ label }) => label);
        const { groups } = await loadBar(createFakeDataverseClient(), LAB, "view");
        expect(labels).toEqual(groups.flatMap(({ list }) => list.controls).map(({ label }) => label));
        const exportMenu = bar!.find(({ id }) => id === "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel")!;
        expect(exportMenu.entries!.length).toBeGreaterThan(1);
        expect(bar!.filter(({ isOwn }) => isOwn).map(({ label }) => label)).toEqual(["V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "Modern A1"]);
        expect(hidden).toEqual(["Mscrm.Form.cmdkit_lab.SaveAndClose"]);
    });

    it.each([
        ["with", (getJson: (url: string) => Promise<unknown>) => getJson],
        ["without", withoutBar],
    ])("is told %s the bar of the app what it does not get", async (_name, wrap) => {
        connect((world) => {
            const [action, , , label] = button("own.Foreign", "Foreign");
            const icon =
                '<CustomAction Id="cmdkit.Mscrm.Form.cmdkit_lab.Save.Icon" Location="Mscrm.Form.cmdkit_lab.Save" Sequence="10"><CommandUIDefinition><Button Id="Mscrm.Form.cmdkit_lab.Save" ModernImage="Edit" /></CommandUIDefinition></CustomAction>';
            const save = '<CommandDefinition Id="Mscrm.SavePrimary"><EnableRules /><DisplayRules /><Actions /></CommandDefinition>';
            store(
                world,
                action!.replace("own.Foreign.Command", "Mscrm.Foreign").replace('ToolTipTitle="Foreign"', 'ToolTipTitle="$LocLabels:own.Foreign.Label"'),
            );
            store(world, label!, menu("own.M", "A"), icon, save);
        }, wrap);
        const { ownButtons, otherChanges } = await read({ table: "cmdkit_lab" });
        const get = (wanted: string) => ownButtons.find(({ id }) => id === wanted);
        // Doing nothing is not the same as doing something nobody here knows.
        expect(get("own.Foreign.Button")).toMatchObject({ command: { id: "Mscrm.Foreign", isOwn: false }, conditions: null, click: null });
        expect(get("cmdkit.lab.F1.Button")).toMatchObject({ command: { isOwn: true }, click: [] });
        expect(get("own.Foreign.Button")!.texts.tooltipTitle).toEqual([{ language: "1033", text: "Foreign" }]);
        expect(get("own.M.A")!.inMenus).toEqual(["own.M.Menu"]);
        // To the user these are changes, though no own button shows them.
        expect(otherChanges).toEqual([
            { kind: "CustomAction", id: "cmdkit.Mscrm.Form.cmdkit_lab.Save.Icon" },
            { kind: "CommandDefinition", id: "Mscrm.SavePrimary" },
        ]);
    });

    it("tells a button of Microsoft that only stands somewhere else from a new one", async () => {
        const id = "Mscrm.Form.cmdkit_lab.Delete";
        connect((world) => {
            const list = "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls";
            store(world, placedIn(list, id, 5), placedIn(list, "own.New", 6), `<HideCustomAction HideActionId="own.Hide" Location="${id}" />`);
        });
        const { ownButtons, hidden } = await read({ table: "cmdkit_lab" });
        expect(ownButtons.flatMap((button) => (button.isOwnVersion ? [button.id] : []))).toEqual([id]);
        expect(hidden).not.toContain(id);
    });

    it("does not take a button for one of the bar when the app does not have it", async () => {
        const list = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel.Controls";
        const place = async (wrap?: typeof withoutBar) => {
            connect((world) => store(world, placedIn(list, "own.Entry", 5)), wrap);
            const { ownButtons } = await read({ table: "cmdkit_lab", bar: "view" });
            return ownButtons.find(({ id }) => id === "own.Entry");
        };
        // In both cases nobody knows the menu around it, so the list has to tell.
        expect(await place()).toMatchObject({ inApp: false, list });
        expect(await place(withoutBar)).toMatchObject({ inApp: null, list });
    });

    it("learns what is wrong with the ribbon", async () => {
        connect((world) => {
            store(world, button("own.New", "New")[0]!);
            world.tables.ribboncommands = world.tables.ribboncommands!.filter(({ command }) => command !== "cmdkit.lab.R1.Command");
        });
        const { problems } = await read({ table: "cmdkit_lab" });
        expect(problems).toContainEqual({
            part: { kind: "CustomAction", id: "own.New.CustomAction" },
            problem: { kind: "missing", what: "command", id: "own.New.Command" },
            blocks: true,
        });
    });

    it("can tell by the version whether the ribbon is still the one it has read", async () => {
        const world = connect();
        const { version } = await read({ table: "cmdkit_lab" });
        // Neither the order of the rows nor the bar somebody asks for makes a difference.
        world.tables.ribbondiffs!.reverse();
        expect((await read({ table: "cmdkit_lab", bar: "view" })).version).toBe(version);
        const [row] = world.tables.ribboncommands!.filter(({ entity, ismanaged }) => entity === "cmdkit_lab" && !ismanaged);
        row!.commanddefinition = String(row!.commanddefinition).replace("<EnableRules>", '<EnableRules><EnableRule Id="Mscrm.Enabled" />');
        expect((await read({ table: "cmdkit_lab" })).version).not.toBe(version);
    });

    it("still gets the own buttons when the app does not tell its bar", async () => {
        connect(undefined, withoutBar);
        const { bar, barProblem, ownButtons } = await read({ table: "cmdkit_lab" });
        expect(bar).toBeNull();
        expect(barProblem).toBe("Gone.");
        expect(ownButtons.length).toBeGreaterThan(10);
    });
});

describe("an environment that does not answer", () => {
    afterEach(() => vi.useRealTimers());

    it("keeps nobody waiting longer than 30 seconds", async () => {
        vi.useFakeTimers();
        connect(undefined, (getJson) => (url) => (url.startsWith("GetClientMetadata") ? new Promise(() => {}) : getJson(url)));
        const reading = read({ table: "cmdkit_lab" });
        await vi.advanceTimersByTimeAsync(30_000);
        expect(await reading).toMatchObject({ bar: null, barProblem: expect.stringContaining("30") as string });
    });
});

describe("the answer to a call that does not work", () => {
    it.each([
        ["an unknown action", { action: "publish" }, "The action must be one of read, check, propose."],
        ["no input", null, "The action must be one of read, check, propose."],
        [
            "an unknown solution",
            { action: "read", solution: "nope" },
            'There is no unmanaged solution "nope". Call read without solution and table to list them.',
        ],
        ["an unknown table", { action: "read", table: "nope" }, 'There is no table "nope". Call read with a solution to list its tables.'],
        ["an unknown bar", { action: "read", table: "cmdkit_lab", bar: "ribbon" }, "bar must be one of form, view, subgrid, top."],
        ["something else than a name", { action: "read", table: 5 }, "table must be a text."],
    ])("says what to change: %s", async (_name, input, error) => {
        connect();
        expect(await call(input)).toEqual({ status: "error", error });
    });

    it("says that a connection is missing", async () => {
        expect(await call({ action: "read" })).toEqual({ status: "error", error: expect.stringContaining("connection") as string });
    });

    it("describes every change a plan can hold", async () => {
        connect();
        const { version } = await read({ table: "cmdkit_lab" });
        const report = (await resultOf({ action: "check", solution: "cmdkit_lab", table: "cmdkit_lab", version, changes: [{}] })) as PlanReport;
        const known = report.valid ? [] : [...report.problems[0]!.problem.matchAll(/"(\w+)"/g)].map(([, name]) => name!);
        expect(known.length).toBeGreaterThan(10);
        for (const name of known) expect(invocation.prefill.properties.changes!.description).toMatch(new RegExp(`\\b${name} \\{`));
    });

    it("keeps to the declared contract, and the log names no input", async () => {
        connect();
        const { properties } = invocation.returnTopic;
        for (const input of [{ action: "read" }, { action: "secret words" }]) {
            const answer = await call(input);
            expect(Object.keys(answer).every((key) => key in properties)).toBe(true);
            expect(properties.status!.enum).toContain(answer.status);
        }
        expect(invocation.prefill.properties.action!.enum).toEqual(["read", "check", "propose"]);
        expect(Object.keys(invocation.prefill.properties)).toEqual(["action", "solution", "table", "bar", "published", "version", "summary", "changes"]);
        expect(agents).toMatchObject({ headlessEntry: "dist/headless.cjs", executionModes: ["headless"] });
        expect(logs.join("\n")).not.toContain("secret");
    });
});
