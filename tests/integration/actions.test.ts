/** What a click does, one thing after the other. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { addressIn, type NewAction } from "../../src/core/ribbon/commandEditing";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { filledIn } from "../../src/core/ribbon/parameters";
import { asInApp } from "../support/bars";
import { edited } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const [R1, R2] = [buttonOf("R1"), buttonOf("R2")];
const COMMAND = "cmdkit.lab.R1.Command";
const CLEAN = { status: "ready", value: [] };
const call = (name: string): NewAction => ({
    kind: "javascript",
    library: "cmdkit_/lab.js",
    functionName: `cmdkit.${name}`,
    parameters: [filledIn("PrimaryControl")],
});
const written = (name: string) =>
    `<JavaScriptFunction Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.${name}"><CrmParameter Value="PrimaryControl" /></JavaScriptFunction>`;
const PAGE = "https://example.com/?a=1&b=2";

/** R1 with these actions, or with the one it has. */
const openWith = async (...actions: string[]) => {
    const change = (ribbon: OwnRibbon) => edited(ribbon, COMMAND, "<Actions>.*</Actions>", `<Actions>${actions.join("")}</Actions>`);
    const lab = await openLab(actions.length ? change : undefined);
    return { ...lab, actions: () => /<Actions>(.*)<\/Actions>/.exec(lab.xmlOf(COMMAND)!)?.[1] };
};

describe("the actions of a button", () => {
    it("can be several, and arrive in the app the way the preview has shown them", async () => {
        const lab = await openWith();
        lab.state().setAction(R1, 1, { kind: "url", address: PAGE });
        lab.state().setAction(R1, 2, call("canRun"));
        expect(lab.actions()).toBe(`${written("hello")}<Url Address="https://example.com/?a=1&amp;b=2" />${written("canRun")}`);
        expect(lab.state().findings).toEqual(CLEAN);
        const preview = lab.shown();
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("change, move and go one by one, and the others stay as they are written", async () => {
        const url = '<Url Address="/a" WinParams="width=300" PassParams="1"><StringParameter Name="t" Value="x" /></Url>';
        const old = '<OutlookCommand ActionType="Help" />';
        const lab = await openWith(url, written("hello"), old);
        lab.state().setAction(R1, 0, { kind: "url", address: "/b" });
        const changed = url.replace('"/a"', '"/b"');
        expect(lab.actions()).toBe(changed + written("hello") + old);
        lab.state().moveActionUp(R1, 2);
        expect(lab.actions()).toBe(changed + old + written("hello"));
        lab.state().removeAction(R1, 0);
        expect(lab.actions()).toBe(old + written("hello"));
        lab.state().setAction(R1, 1, { kind: "url", address: PAGE });
        expect(lab.actions()).toBe(`${old}<Url Address="https://example.com/?a=1&amp;b=2" />`);
    });

    it("only change for this button, also when another one runs the same command", async () => {
        const lab = await openLab((ribbon) => edited(ribbon, R2.action, 'Command="[^"]*"', `Command="${COMMAND}"`));
        const before = lab.xmlOf(COMMAND);
        lab.state().setAction(R1, 1, call("canRun"));
        expect(lab.xmlOf(COMMAND)).toBe(before);
        expect(lab.xmlOf(`${COMMAND}.2`)).toContain(written("canRun"));
    });
});

it.each([
    [" https://example.com/a?b={c} ", "https://example.com/a?b={c}"],
    ["HTTP://intranet", "HTTP://intranet"],
    ["/main.aspx?pagetype=dashboard", "/main.aspx?pagetype=dashboard"],
    // The app would take these for a page beside its own, or run them.
    ["example.com", null],
    ["javascript:alert(1)", null],
    ["https://", null],
    ["//example.com", null],
    ["/\\example.com", null],
    ["https://a b.com", null],
    ["https://example.com/\u0001", null],
    ["", null],
])("takes %j for the address %j", (text, address) => {
    expect(addressIn(text)).toBe(address);
});
