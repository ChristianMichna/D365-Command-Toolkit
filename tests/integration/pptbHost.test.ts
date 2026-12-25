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

it("runs an action of Dataverse, and creates and removes a row through PPTB", async () => {
    const asked: unknown[] = [];
    const actions = createPptbDataverseActions({
        execute: (request) => Promise.resolve({ asked: asked.push(request) }),
        create: (table, row) => Promise.resolve({ id: `${table} ${String(row.name)}` }),
        delete: (table, id) => Promise.resolve(void asked.push(`${table} ${id}`)),
    });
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
