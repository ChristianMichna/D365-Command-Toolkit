/** What an AI gets: the entry PPTB calls, with the objects of the host on globalThis, and the contract declared for it (pptb.config.json). */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { RibbonReport } from "../../src/core/agent/readRibbon";
import { invokeHeadless } from "../../src/headless";
import { button } from "../support/drafts";

const { invocation, agents } = JSON.parse(readFileSync("pptb.config.json", "utf8")) as {
    invocation: Record<"prefill" | "returnTopic", { properties: Record<string, { enum?: string[] }> }>;
    agents: { headlessEntry: string; executionModes: string[] };
};

const logs: string[] = [];
const context = { updateProgress: () => {}, logger: { info: (message: string) => logs.push(message) } };

function connect(change: (world: FakeWorld) => void = () => {}, wrap = (getJson: (url: string) => Promise<unknown>) => getJson) {
    const world = demoWorld();
    change(world);
    const { getJson } = { getJson: (url: string) => createFakeDataverseClient(world).getJson(url) };
    Object.assign(globalThis, { dataverseAPI: { queryData: wrap(getJson) }, toolboxAPI: {} });
    return world;
}
async function read(input: Record<string, unknown>): Promise<RibbonReport> {
    const answer = await invokeHeadless({ action: "read", ...input }, context);
    if (answer.status !== "success") throw new Error(answer.error);
    return answer.result as RibbonReport;
}

afterEach(() => {
    Reflect.deleteProperty(globalThis, "dataverseAPI");
    Reflect.deleteProperty(globalThis, "toolboxAPI");
    logs.length = 0;
});

describe("an AI that reads", () => {
    it("finds its way from the solutions over their tables", async () => {
        connect();
        expect(await invokeHeadless({ action: "read" }, context)).toMatchObject({
            status: "success",
            result: { solutions: [{ name: "cmdkit_lab", displayName: "cmdkit_lab" }, { name: "Default" }] },
        });
        const answer = await invokeHeadless({ action: "read", solution: "cmdkit_lab" }, context);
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
                    id: "cmdkit.lab.R3.Enable",
                    sharedWith: [],
                    type: "enable",
                },
            ],
            icon: "$webresource:cmdkit_/star.svg",
            id: "cmdkit.lab.R3.Button",
            inMenus: [],
            isMenu: false,
            label: "Drei",
            tooltip: {
                text: "Drei",
                title: "Drei",
            },
        });
        // Those of the other bars belong to other questions.
        expect(new Set(ownButtons.map(({ bar }) => bar))).toEqual(new Set(["form"]));
    });

    it("gets the whole bar in the order of the app, with menus and hidden buttons", async () => {
        connect();
        const { bar, hidden } = await read({ table: "cmdkit_lab", bar: "view" });
        const labels = bar!.map(({ label }) => label);
        expect(labels).toContain("Delete");
        expect(bar!.find(({ id }) => id === "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel")?.entries?.length).toBeGreaterThan(1);
        expect(bar!.filter(({ isOwn }) => isOwn).length).toBeGreaterThan(1);
        expect(hidden).toEqual(["Mscrm.Form.cmdkit_lab.SaveAndClose"]);
    });

    it("learns what is wrong with the ribbon", async () => {
        connect((world) => {
            world.tables.ribbondiffs!.push({ ismanaged: false, entity: "cmdkit_lab", diffid: "own.New.CustomAction", rdx: button("own.New", "New")[0] });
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
        connect(undefined, (getJson) => (url) => (url.startsWith("GetClientMetadata") ? Promise.reject(new Error("Gone.")) : getJson(url)));
        const { bar, barProblem, ownButtons } = await read({ table: "cmdkit_lab" });
        expect(bar).toBeNull();
        expect(barProblem).toBe("Gone.");
        expect(ownButtons.length).toBeGreaterThan(10);
    });
});

describe("the answer to a call that does not work", () => {
    it.each([
        ["an unknown action", { action: "publish" }, 'The action must be "read".'],
        ["no input", null, 'The action must be "read".'],
        ["an unknown solution", { action: "read", solution: "nope" }, 'There is no solution "nope". Call read without solution and table to list them.'],
        ["an unknown table", { action: "read", table: "nope" }, 'There is no table "nope". Call read with a solution to list its tables.'],
        ["an unknown bar", { action: "read", table: "cmdkit_lab", bar: "ribbon" }, "bar must be one of form, view, subgrid."],
        ["something else than a name", { action: "read", table: 5 }, "table must be a text."],
    ])("says what to change: %s", async (_name, input, error) => {
        connect();
        expect(await invokeHeadless(input, context)).toEqual({ status: "error", error });
    });

    it("says that a connection is missing", async () => {
        expect(await invokeHeadless({ action: "read" }, context)).toEqual({ status: "error", error: expect.stringContaining("connection") as string });
    });

    it("keeps to the declared contract, and the log names no input", async () => {
        connect();
        const { properties } = invocation.returnTopic;
        for (const input of [{ action: "read" }, { action: "secret words" }]) {
            const answer = await invokeHeadless(input, context);
            expect(Object.keys(answer).every((key) => key in properties)).toBe(true);
            expect(properties.status!.enum).toContain(answer.status);
        }
        expect(invocation.prefill.properties.action!.enum).toEqual(["read"]);
        expect(Object.keys(invocation.prefill.properties)).toEqual(["action", "solution", "table", "bar"]);
        expect(agents).toMatchObject({ headlessEntry: "dist/headless.cjs", executionModes: ["headless"] });
        expect(logs.join("\n")).not.toContain("secret");
    });
});
