import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl } from "../../src/core/ribbon/appBar";
import { offersFor } from "../../src/core/ribbon/offers";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { asInApp, withoutHidden } from "../support/bars";
import { writeXml } from "../../src/core/xml/xml";
import { setAction } from "../../src/core/ribbon/commandEditing";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { filledIn } from "../../src/core/ribbon/parameters";
import { button, edited, EVERY_KIND, overrides, withParts } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { action, inExportMenu, LAB, PROVEN } from "../support/publishing";

const [R1, R2] = [buttonOf("R1"), buttonOf("R2")];
const NEW = "cmdkit.cmdkit_lab.Button1";
const newButton = { id: `${NEW}.Button`, action: `${NEW}.CustomAction` };
const HELLO = { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" } as const;
const CLEAN = { status: "ready", value: [] };

const keptBy = (rule: string) => `<DisplayRules><DisplayRule Id="${rule}" /></DisplayRules>`;

const addScript = (world: FakeWorld, name: string, script: string) =>
    world.tables.webresourceset!.push({ name, webresourcetype: 3, content: Buffer.from(script).toString("base64"), dependencyxml: null });

describe("a new button", () => {
    it("stands behind the one the user was at, with a command that does nothing yet", async () => {
        const { state, changes, orderIn } = await openLab();
        expect(state().addButton("Freigeben", { beside: R1.id, side: "after" })).toBe(newButton.id);
        expect(orderIn("Save").slice(5, 7)).toEqual(["R1", NEW]);
        expect(changes()).toEqual([action(NEW), { kind: "CommandDefinition", id: `${NEW}.Command` }]);
        expect(state().findings).toEqual(CLEAN);
        state().undo();
        expect(state().edits).toBeNull();
    });

    it.each([
        ["form", "Mscrm.Form.account.MainTab.Save.Controls"],
        ["view", "Mscrm.HomepageGrid.account.MainTab.Management.Controls"],
        ["subgrid", "Mscrm.SubGrid.account.MainTab.Management.Controls"],
    ] as const)("can be added to the %s before the bar is there", async (location, list) => {
        const { state, hold } = await openLab();
        hold("GetClientMetadata");
        void state().openTable({ name: "account", displayName: "Account", traits: [] }, location);
        await expect.poll(() => state().findings).toEqual(CLEAN);
        expect(state().addButton("Freigeben", null)).toBe("cmdkit.account.Button1.Button");
        expect(state().edits?.draft.parts[0]!.xml.attributes.Location).toBe(`${list}._children`);
        expect(state().findings).toEqual(CLEAN);
    });

    it("gets a number no other own one has, because Dataverse decides about the order of equal ones", async () => {
        const { state, hold, draft } = await openLab();
        hold("GetClientMetadata");
        void state().selectLocation("view");
        const added = [state().addButton("Freigeben", null), state().addButton("Prüfen", null, "menu")];
        const numbers = ownButtons(draft()).flatMap(({ location, sequence }) => (location === "view" ? [sequence] : []));
        expect(new Set(numbers).size).toBe(numbers.length);
        const inOrder = ownChains(draft(), null).flatMap(({ button }) => (button.location === "view" && !button.modern ? [button.id] : []));
        expect(inOrder.slice(-2)).toEqual(added);
    });

    it("gets an id that neither this ribbon nor an installed solution has", async () => {
        const { state, world } = await openLab((ribbon) => withParts(ribbon, ...button(NEW, "First")));
        world.tables.ribboncommands!.push({ entity: LAB.name, ismanaged: true, command: "cmdkit.cmdkit_lab.Button2.Command" });
        await state().openTable(LAB, "form");
        expect(state().addButton("Freigeben", null)).toBe("cmdkit.cmdkit_lab.Button3.Button");
    });

    it("gets no id a button has whose action is named in another way", async () => {
        const { state } = await openLab((ribbon) => edited(ribbon, R1.action, 'Id="cmdkit.lab.R1.Button"', `Id="${newButton.id.toUpperCase()}"`));
        expect(state().addButton("Freigeben", null)).toBe("cmdkit.cmdkit_lab.Button2.Button");
        expect(state().findings).toEqual(CLEAN);
    });

    it("does not take the id of one that is deleted, but still published", async () => {
        const { state } = await openLab((ribbon) => withParts(ribbon, ...button(NEW, "First")));
        state().deleteButton(newButton);
        expect(state().addButton("Freigeben", null)).toBe("cmdkit.cmdkit_lab.Button2.Button");
    });

    it.each([
        ["form", R2.id, "Mscrm.CanWritePrimary", [filledIn("PrimaryControl")]],
        ["view", buttonOf("V2").id, "Mscrm.SelectionCountExactlyOne", EVERY_KIND],
    ] as const)("on the %s arrives in the app the way the preview has shown it", async (location, beside, microsofts, parameters) => {
        const { state, world, own, draft, shown, run } = await openLab(undefined, location);
        state().addButton("Freigeben & <mehr>", { beside, side: "after" });
        state().setText(newButton, { attribute: "ToolTipTitle", language: null }, "Gibt frei");
        state().setAction(newButton, 0, { ...HELLO, parameters: [...parameters] });
        state().addCondition(newButton, { type: "enable", id: "cmdkit.lab.R2.Enable" });
        state().addCondition(newButton, { type: "enable", id: microsofts });
        expect(state().findings).toEqual(CLEAN);
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, location))).toEqual(asInApp(preview));
    });
});

describe("the function of a button", () => {
    const chainOf = (lab: Awaited<ReturnType<typeof openLab>>, id: string) => ownChains(lab.draft(), null).find((chain) => chain.button.id === id)!;

    it("can be another one, and still gets the same unless the user says something else", async () => {
        const lab = await openLab((ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", "</JavaScriptFunction>", '<StringParameter Value="x" />$&'));
        lab.state().setAction(R1, 0, { ...HELLO, functionName: "cmdkit.canRun" });
        expect(lab.changes()).toEqual([{ kind: "CommandDefinition", id: "cmdkit.lab.R1.Command" }]);
        expect(chainOf(lab, R1.id).actions).toEqual([
            {
                kind: "javascript",
                library: "cmdkit_/lab.js",
                functionName: "cmdkit.canRun",
                parameters: [filledIn("PrimaryControl"), { element: "StringParameter", value: "x" }],
            },
        ]);
        lab.state().setAction(R1, 0, { ...HELLO, parameters: [] });
        expect(chainOf(lab, R1.id).actions).toMatchObject([{ functionName: "cmdkit.hello", parameters: [] }]);
    });

    it("keeps everything a value says that stays, so that the check still finds what is wrong with it", async () => {
        const { own, state } = await openLab();
        const wrong = edited(own(), "cmdkit.lab.R1.Command", "</JavaScriptFunction>", '<StringParameter Value="x" Name="n" />$&');
        const parameters = [{ element: "IntParameter", value: "1" }, { element: "StringParameter", value: "x" }, filledIn("PrimaryControl")];
        const { parts } = setAction(wrong, R1, 0, { ...HELLO, parameters }, state().surroundings!);
        expect(writeXml(parts.find(({ id }) => id === "cmdkit.lab.R1.Command")!.xml)).toContain(
            '<IntParameter Value="1" /><StringParameter Value="x" Name="n" /><CrmParameter Value="PrimaryControl" />',
        );
    });

    it("does not change for another button with the same command", async () => {
        const lab = await openLab((ribbon) => edited(ribbon, R2.action, 'Command="[^"]*"', 'Command="CMDKIT.LAB.R1.COMMAND"'));
        lab.state().setAction(R1, 0, { ...HELLO, functionName: "cmdkit.canRun" });
        expect(chainOf(lab, R1.id).actions).toMatchObject([{ functionName: "cmdkit.canRun" }]);
        expect(chainOf(lab, R2.id).actions).toMatchObject([{ functionName: "cmdkit.hello" }]);
        expect(lab.state().findings).toEqual(CLEAN);
    });

    it("does not change for the buttons of Microsoft whose command an own one runs", async () => {
        const lab = await openLab((ribbon) => withParts(edited(ribbon, R2.action, 'Command="[^"]*"', 'Command="Mscrm.SavePrimary"'), ...overrides));
        const before = lab.xmlOf("Mscrm.SavePrimary");
        lab.state().setAction(R2, 0, { ...HELLO, functionName: "cmdkit.canRun" });
        expect(lab.xmlOf("Mscrm.SavePrimary")).toBe(before);
        expect(chainOf(lab, R2.id)).toMatchObject({ button: { command: "cmdkit.lab.R2.Command.2" }, actions: [{ functionName: "cmdkit.canRun" }] });
    });

    it("changes for this button only when the command is one of Microsoft, and not at all when this bar does not tell about it", async () => {
        const running = (command: string) => openLab((ribbon) => edited(ribbon, R2.action, 'Command="[^"]*"', `Command="${command}"`));
        const { state, changes, draft } = await running("Mscrm.SavePrimary");
        state().setAction(R2, 0, HELLO);
        expect(changes()).toMatchObject([{ id: R2.action }, { kind: "CommandDefinition" }]);
        expect(ownChains(draft(), null).find(({ button }) => button.id === R2.id)!.actions).toMatchObject([HELLO]);
        const unknown = await running("Mscrm.HomepageGrid.Deactivate");
        unknown.state().setAction(R2, 0, HELLO);
        expect(unknown.changes()).toEqual([]);
    });

    it("is checked although the user has named another one while the check was still running", async () => {
        const { state, world, hold } = await openLab();
        for (const name of ["a", "b"]) addScript(world, `cmdkit_/${name}.js`, `var ${name} = { approve: function () {} };`);
        const release = hold("webresourceset");
        state().setAction(R1, 0, { kind: "javascript", library: "cmdkit_/a.js", functionName: "a.approve" });
        state().setAction(R2, 0, { kind: "javascript", library: "cmdkit_/b.js", functionName: "b.approve" });
        release();
        await expect.poll(() => state().findings.status).toBe("ready");
        expect(state().findings).toEqual(CLEAN);
    });

    it("may come from a script the ribbon did not use before, and the check looks into it", async () => {
        const { state, world, requests } = await openLab();
        addScript(world, "cmdkit_/more.js", "var more = { approve: function () {} };");
        state().addButton("Freigeben", null);
        state().setAction(newButton, 0, {
            kind: "javascript",
            library: "cmdkit_/more.js",
            functionName: "more.approve",
            parameters: [filledIn("PrimaryControl")],
        });
        // Until the answer is there, nobody can say that it is missing.
        expect(state().findings.status).toBe("loading");
        await expect.poll(() => state().findings).toEqual(CLEAN);
        state().setAction(newButton, 0, { kind: "javascript", library: "cmdkit_/more.js", functionName: "more.reject" });
        await expect
            .poll(() => state().findings)
            .toMatchObject({ status: "ready", value: [{ problem: { kind: "missing", what: "function", id: "more.reject" } }] });
        state().undo();
        await expect.poll(() => state().findings).toEqual(CLEAN);
        const count = requests.length;
        state().setText(newButton, { attribute: "LabelText", language: null }, "Los");
        expect(state().findings).toEqual(CLEAN);
        expect(requests).toHaveLength(count);
    });
});

describe("the conditions of a button", () => {
    const ENABLE = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;

    it("can be taken over from another button and taken away again", async () => {
        const { state, changes, draft } = await openLab();
        const conditionsOf = (id: string) =>
            ownChains(draft(), null)
                .find((chain) => chain.button.id === id)!
                .conditions.map((condition) => condition.id);
        state().addCondition(R2, ENABLE);
        state().addCondition(R2, ENABLE);
        expect(conditionsOf(R2.id)).toEqual(["cmdkit.lab.R2.Enable", ENABLE.id]);
        state().removeCondition(R1, ENABLE);
        expect(conditionsOf(R1.id)).not.toContain(ENABLE.id);
        expect(changes().map(({ id }) => id)).toEqual(["cmdkit.lab.R1.Command", "cmdkit.lab.R2.Command"]);
        state().removeCondition(R2, ENABLE);
        // Nobody needs the rule any more.
        expect(changes()).toEqual([
            { kind: "EnableRule", id: ENABLE.id },
            { kind: "CommandDefinition", id: "cmdkit.lab.R1.Command" },
        ]);
        expect(state().findings).toEqual(CLEAN);
    });

    it("are not offered when they keep a button from the app", async () => {
        const rule = "Mscrm.HideOnModern";
        const { draft, shown } = await openLab((ribbon) => edited(ribbon, "cmdkit.lab.R2.Command", "<DisplayRules */>", keptBy(rule)));
        const chains = ownChains(draft(), shown());
        const { own } = offersFor(
            chains.find(({ button: { id } }) => id === R1.id)!,
            chains,
            draft(),
            shown(),
        );
        expect(own.map(({ condition }) => condition.id)).not.toContain(rule);
    });

    it("bring a button into the preview or out of it when Dataverse goes by them", async () => {
        const hidden = { type: "display", id: "Mscrm.HideOnModern" } as const;
        const { state, world, own, draft, shown, run } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R2.Command", "<DisplayRules */>", keptBy(hidden.id)),
        );
        state().removeCondition(R2, hidden);
        state().addCondition(R1, hidden);
        const preview = shown();
        const ids = everyControl(preview).map(({ id }) => id);
        expect([ids.includes(R1.id), ids.includes(R2.id)]).toEqual([false, true]);
        expect(await run(own(), draft())).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("are offered from the same bar only", async () => {
        const { draft, shown } = await openLab(undefined, "view");
        const chains = ownChains(draft(), shown());
        const chain = chains.find(({ button: { id } }) => id === buttonOf("V1").id)!;
        const offered = offersFor(chain, chains, draft(), shown()).own.map(({ condition }) => condition.id);
        expect(offered).toContain("cmdkit.lab.V4.Enable");
        expect(offered.filter((id) => /^cmdkit\.lab\.[FR]/.test(id))).toEqual([]);
    });

    it("arrive in the app the way the preview has shown them, also with a command that gets copied", async () => {
        const { state, world, own, draft, shown, run } = await openLab((ribbon) =>
            edited(ribbon, R2.action, 'Command="[^"]*"', 'Command="cmdkit.lab.R1.Command"'),
        );
        state().removeCondition(R2, ENABLE);
        state().addCondition(R2, { type: "enable", id: "Mscrm.CanWritePrimary" });
        state().addCondition(buttonOf("F1"), ENABLE);
        state().addCondition(buttonOf("F1"), { type: "display", id: "Mscrm.PrimaryIsActive" });
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(await loadBar(createFakeDataverseClient(world), LAB, "form")).toEqual(withoutHidden(preview));
    });

    it("arrive for an entry in a menu of Microsoft as well", async () => {
        const { state, world, own, draft, shown, run } = await openLab((ribbon) => withParts(ribbon, inExportMenu), "view");
        state().addCondition({ id: "own.Export.Button", action: "own.Export.CustomAction" }, ENABLE);
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "view"))).toEqual(asInApp(preview));
    });

    it("stay for another button with the same command", async () => {
        const { state, xmlOf } = await openLab((ribbon) => edited(ribbon, R2.action, 'Command="[^"]*"', 'Command="cmdkit.lab.R1.Command"'));
        state().removeCondition(R1, ENABLE);
        expect(xmlOf("cmdkit.lab.R1.Command")).toContain(ENABLE.id);
        expect(xmlOf(R1.action)).toContain('Command="cmdkit.lab.R1.Command.2"');
        expect(xmlOf("cmdkit.lab.R1.Command.2")).not.toContain(ENABLE.id);
    });
});

describe("the scripts of the environment", () => {
    it("are offered with the functions a button can call", async () => {
        const { state, world } = await openLab();
        addScript(world, "cmdkit_/more.js", "\uFEFFvar more = { approve: function () { return 'ü'; } };");
        await state().loadScripts();
        expect(state().scripts).toMatchObject({ status: "ready", value: expect.arrayContaining(["cmdkit_/lab.js", "cmdkit_/more.js"]) as unknown });
        await state().loadFunctions("cmdkit_/lab.js");
        expect(state().functions).toEqual({ status: "ready", value: ["cmdkit.canRun", "cmdkit.hello"] });
        await state().loadFunctions("cmdkit_/more.js");
        expect(state().functions).toEqual({ status: "ready", value: ["more.approve"] });
    });
});
