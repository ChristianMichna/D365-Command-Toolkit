import { expect, it } from "vitest";
import {
    createPptbDataverseActions,
    createPptbDataverseClient,
    createPptbLocalStore,
    createPptbOpenPage,
    createPptbSaveFile,
    pptbEnvironment,
} from "../../src/adapters/pptb/pptbHost";

it("hands the URL of the core to PPTB and its answer back as they are", async () => {
    const url = "ribbondiffs?$select=diffid,rdx&$filter=entity%20eq%20'cmdkit_lab'";
    const answer = { value: [{ diffid: "x" }] };
    const client = createPptbDataverseClient({ queryData: (asked) => (asked === url ? Promise.resolve(answer) : Promise.reject(new Error(asked))) });
    expect(await client.getJson(url)).toBe(answer);
});

it("knows the address of the environment without a slash at the end", async () => {
    const connection = { id: "1", name: "Contoso", url: "https://contoso.crm4.dynamics.com/", environment: "Dev" as const };
    const environment = await pptbEnvironment({ getActiveConnection: () => Promise.resolve(connection) });
    expect(environment).toEqual({ name: "Contoso", url: "https://contoso.crm4.dynamics.com", stage: "Dev" });
});

const address = () => Promise.resolve("https://contoso.example");

/** PPTB with an answer for every request of a transaction. */
function transacting(status: number, body?: unknown) {
    const asked: unknown[] = [];
    const notAsked = () => Promise.reject(new Error("Not asked for."));
    const executeTransaction: DataverseAPI.API["executeTransaction"] = (requests) => {
        asked.push(...requests);
        return Promise.resolve(requests.map(() => ({ status, body }) as DataverseAPI.BatchResult));
    };
    return { asked, actions: createPptbDataverseActions({ execute: notAsked, create: notAsked, delete: notAsked, executeTransaction }, address) };
}

it("sends several changes as one, with the whole address of a row they point to", async () => {
    const { asked, actions } = transacting(204);
    await actions.transact([
        { method: "PATCH", url: "appactions(1)", body: { sequence: 5 } },
        { method: "POST", url: "appactions(1)/rules/$ref", body: { "@odata.id": "appactionrules(2)" } },
        { method: "DELETE", url: "appactions(3)" },
    ]);
    // A header would make PPTB ask the user first.
    expect(asked).toEqual([
        { method: "PATCH", url: "appactions(1)", body: { sequence: 5 } },
        { method: "POST", url: "appactions(1)/rules/$ref", body: { "@odata.id": "https://contoso.example/api/data/v9.2/appactionrules(2)" } },
        { method: "DELETE", url: "appactions(3)" },
    ]);
});

it("fails when Dataverse refuses one of several changes, which PPTB only tells in the answer", async () => {
    const { actions } = transacting(400, { error: { message: "Flyout and standard can only be child of group parent button." } });
    await expect(actions.transact([{ method: "DELETE", url: "appactions(3)" }])).rejects.toThrow("Flyout and standard");
});

it("sends no part of several changes where the host cannot send them as one", async () => {
    const notAsked = () => Promise.reject(new Error("Not asked for."));
    const actions = createPptbDataverseActions({ execute: notAsked, create: notAsked, delete: notAsked }, address);
    await expect(actions.transact([{ method: "DELETE", url: "appactions(3)" }])).rejects.toThrow("desktop app");
});

it("runs an action of Dataverse, and creates and removes a row through PPTB", async () => {
    const asked: unknown[] = [];
    const actions = createPptbDataverseActions(
        {
            execute: (request) => Promise.resolve({ asked: asked.push(request) }),
            create: (table, row) => Promise.resolve({ id: `${table} ${String(row.name)}` }),
            delete: (table, id) => Promise.resolve(void asked.push(`${table} ${id}`)),
            executeTransaction: () => Promise.reject(new Error("Not asked for.")),
        },
        address,
    );
    expect(await actions.create("webresource", { name: "a.svg" })).toBe("webresource a.svg");
    await actions.execute("PublishXml", { ParameterXml: "<x />" });
    await actions.remove("solution", "1");
    expect(asked).toEqual([{ operationName: "PublishXml", operationType: "action", parameters: { ParameterXml: "<x />" } }, "solution 1"]);
});

it("lets PPTB ask where a file shall go", async () => {
    const saved: unknown[] = [];
    await createPptbSaveFile({ saveFile: (path, content) => Promise.resolve(saved.push([path, content]) ? null : null) })("lab-1.xml", "<x />");
    expect(saved).toEqual([["lab-1.xml", "<x />"]]);
});

it("opens an address in the browser of the connection", async () => {
    const opened: string[] = [];
    await createPptbOpenPage({ openInConnectionBrowser: (url) => Promise.resolve(void opened.push(url)) })("https://contoso.example/main.aspx");
    expect(opened).toEqual(["https://contoso.example/main.aspx"]);
});

it("keeps the history in the settings PPTB has for the tool", async () => {
    const kept = new Map<string, unknown>();
    const store = createPptbLocalStore({ get: (key) => Promise.resolve(kept.get(key)), set: (key, value) => Promise.resolve(void kept.set(key, value)) });
    expect(await store.get("history|x")).toBeUndefined();
    await store.set("history|x", [1]);
    expect(await store.get("history|x")).toEqual([1]);
});
