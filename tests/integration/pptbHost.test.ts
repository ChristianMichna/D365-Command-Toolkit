import { expect, it } from "vitest";
import { createPptbDataverseClient } from "../../src/adapters/pptb/pptbHost";

it("hands the URL of the core to PPTB and its answer back as they are", async () => {
    const url = "ribbondiffs?$select=diffid,rdx&$filter=entity%20eq%20'cmdkit_lab'";
    const answer = { value: [{ diffid: "x" }] };
    const client = createPptbDataverseClient({ queryData: (asked) => (asked === url ? Promise.resolve(answer) : Promise.reject(new Error(asked))) });
    expect(await client.getJson(url)).toBe(answer);
});
