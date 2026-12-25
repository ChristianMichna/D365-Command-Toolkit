/** Calls the tool the way PPTB does for an AI: the built entry, with the objects of the host on globalThis. */
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { AgentAnswer } from "../../src/core/agent/agentTool";
import type { readRibbon } from "../../src/core/agent/readRibbon";
import { partOf } from "../../src/core/ribbon/ownRibbon";
import { parseXml } from "../../src/core/xml/xml";
import { invokeHeadless } from "../../src/headless";
import { LAB } from "./publishing";

type GetJson = (url: string) => Promise<unknown>;

export const logs: string[] = [];
const context = { updateProgress: () => {}, logger: { info: (message: string) => logs.push(message) } };

export const call = (input: unknown): Promise<AgentAnswer> => invokeHeadless(input, context);

/** Connects the lab environment. */
export function connect(change: (world: FakeWorld) => void = () => {}, wrap = (getJson: GetJson) => getJson): FakeWorld {
    const world = demoWorld();
    change(world);
    const getJson = (url: string) => createFakeDataverseClient(world).getJson(url);
    Object.assign(globalThis, { dataverseAPI: { queryData: wrap(getJson) }, toolboxAPI: {} });
    return world;
}

export function disconnect() {
    Reflect.deleteProperty(globalThis, "dataverseAPI");
    Reflect.deleteProperty(globalThis, "toolboxAPI");
    logs.length = 0;
}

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

export const read = async (input: Record<string, unknown>) => (await resultOf({ action: "read", ...input })) as Awaited<ReturnType<typeof readRibbon>>;
