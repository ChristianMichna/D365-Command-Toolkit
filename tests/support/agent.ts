/** Calls the tool the way PPTB does for an AI: the built entry, with the objects of the host on globalThis. */
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import type { AgentAnswer } from "../../src/core/agent/agentTool";
import type { readRibbon } from "../../src/core/agent/readRibbon";
import { createDrafts } from "../../src/core/ribbon/drafts";
import { loadOwnRibbon, partOf } from "../../src/core/ribbon/ownRibbon";
import { parseXml } from "../../src/core/xml/xml";
import { invokeHeadless } from "../../src/headless";
import { LAB, type Change } from "./publishing";

type GetJson = (url: string) => Promise<unknown>;

export const logs: string[] = [];
const context = { updateProgress: () => {}, logger: { info: (message: string) => logs.push(message) } };

export const call = (input: unknown): Promise<AgentAnswer> => invokeHeadless(input, context);

const CONNECTION = { name: "Lab", url: "https://lab.example/", environment: "Dev" };
/** The settings PPTB keeps for the tool, which the window writes and an AI can read. */
let settings = createFakeLocalStore();

/** Connects the lab environment. */
export function connect(change: (world: FakeWorld) => void = () => {}, wrap = (getJson: GetJson) => getJson): FakeWorld {
    const world = demoWorld();
    change(world);
    const getJson = (url: string) => createFakeDataverseClient(world).getJson(url);
    Object.assign(globalThis, {
        dataverseAPI: { queryData: wrap(getJson) },
        toolboxAPI: { settings, connections: { getActiveConnection: () => Promise.resolve(CONNECTION) } },
    });
    return world;
}

export function disconnect() {
    Reflect.deleteProperty(globalThis, "dataverseAPI");
    Reflect.deleteProperty(globalThis, "toolboxAPI");
    logs.length = 0;
    settings = createFakeLocalStore();
}

/** What the tool window has on the same computer. */
export const windowHost = (world: FakeWorld) => ({
    client: createFakeDataverseClient(world),
    localStore: settings,
    loadEnvironment: () => Promise.resolve({ name: "Lab", url: "https://lab.example", stage: "Dev" }),
});

/** The user has changed the lab table in the window, and has not published it. */
export async function leaveDraft(world: FakeWorld, change: Change) {
    const base = await loadOwnRibbon(createFakeDataverseClient(world), LAB.name);
    await createDrafts(settings, "https://lab.example").save(LAB.name, { base, draft: change(base), savedAt: new Date().toISOString() });
}

/** PPTB does not answer any more for what an AI has proposed. */
export function hangSettings() {
    const get = settings.get.bind(settings);
    settings.get = (key) => (key.startsWith("proposals|") ? new Promise(() => {}) : get(key));
}
export const breakDraft = () => settings.set("draft|https://lab.example|cmdkit_lab", { base: "?" });

/** The app does not tell its bar. */
export const withoutBar = (getJson: GetJson) => (url: string) => (url.startsWith("GetClientMetadata") ? Promise.reject(new Error("Gone.")) : getJson(url));

/** Publishes parts for the lab table. */
export function store(world: FakeWorld, ...parts: string[]) {
    for (const text of parts) {
        const { id, xml } = partOf(parseXml(text));
        const row = { ismanaged: false, entity: LAB.name };
        if (xml.name === "CommandDefinition") world.tables.ribboncommands!.push({ ...row, command: id, commanddefinition: text });
        else world.tables.ribbondiffs!.push({ ...row, diffid: id, rdx: text });
    }
}

export async function resultOf(input: Record<string, unknown>): Promise<unknown> {
    const answer = await call(input);
    if (answer.status !== "success") throw new Error(answer.error);
    return answer.result;
}

export const read = async (input: Record<string, unknown>) =>
    (await resultOf({ action: "read", ...input })) as Awaited<ReturnType<typeof readRibbon>> & { proposal?: Record<string, unknown> };
