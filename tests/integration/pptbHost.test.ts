import { expect, it } from "vitest";
import { createPptbDataverseActions, createPptbDataverseClient, pptbEnvironment } from "../../src/adapters/pptb/pptbHost";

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

it("runs an action of Dataverse through PPTB", async () => {
    const asked: unknown[] = [];
    const actions = createPptbDataverseActions({ execute: (request) => Promise.resolve({ asked: asked.push(request) }) });
    await actions.execute("PublishXml", { ParameterXml: "<x />" });
    expect(asked).toEqual([{ operationName: "PublishXml", operationType: "action", parameters: { ParameterXml: "<x />" } }]);
});
