import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import { createPublishStore, type PublishState } from "../../src/app/publishStore";
import type { DataverseClient } from "../../src/core/ports";
import { textsOf } from "../../src/core/ribbon/editing";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon, verdictOf } from "../../src/core/ribbon/publish";
import { createHistory } from "../../src/core/ribbon/history";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { edited, without } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, type Actions } from "../support/publishing";

const [R1, R3] = [buttonOf("R1"), buttonOf("R3")];
const R1_LABEL = "cmdkit.lab.R1.Label";
const LABEL = { attribute: "LabelText", language: "1033" } as const;

/** The open lab table with everything a publish needs. */
async function setup() {
    const lab = await openLab();
    const { world, state } = lab;
    const fake = createFakeDataverseActions(world);
    let isRefused: (name: string) => boolean = () => false;
    let lost = "";
    let finishLate = (): Promise<unknown> => Promise.resolve();
    let release = () => {};
    let held = Promise.resolve();
    const actions: Actions = {
        ...fake,
        execute: async (name, parameters) => {
            await held;
            if (isRefused(name)) throw new Error(`${name} was refused.`);
            if (name !== lost) return fake.execute(name, parameters);
            finishLate = () => fake.execute(name, parameters);
            throw new Error("504");
        },
    };
    const environment = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
    const loadEnvironment = vi.fn(() => Promise.resolve(environment));
    const wait = () => Promise.resolve();
    const online = createFakeDataverseClient(world);
    let isOffline = false;
    const client: DataverseClient = { getJson: (url) => (isOffline ? Promise.reject(new Error("No connection.")) : online.getJson(url)) };
    const store = createPublishStore({ client, actions, localStore: createFakeLocalStore(), loadEnvironment, wait }, { getState: state });
    await store.getState().loadEnvironment();
    const labelOf = (ribbon: OwnRibbon, button = R1) => textsOf(ribbon, button, "LabelText")[0]!.text;
    const publishing = () => store.getState().publishing!;
    return {
        ...lab,
        publishState: store.getState,
        publishing,
        /** Decides for every action whether Dataverse refuses it. */
        refuse: (when: (name: string) => boolean) => void (isRefused = when),
        environment,
        loadEnvironment,
        labelOf,
        rename: (text: string, button = R1) => state().setText(button, LABEL, text),
        verdict: () => {
            const { result } = publishing();
            return result?.kind === "written" ? verdictOf(result.proof) : result?.kind;
        },
        setOffline: (is: boolean) => void (isOffline = is),
        /** The answer to this action gets lost, and Dataverse finishes it when the test says so. */
        loseAnswerTo: (name: string) => void (lost = name),
        finishLate: () => finishLate(),
        stored: () => loadOwnRibbon(client, LAB.name),
        holdActions: () => void (held = new Promise((resolve) => (release = resolve))),
        releaseActions: () => release(),
        /** Somebody else publishes a change of their own. */
        async publishElsewhere(change: (ribbon: OwnRibbon) => OwnRibbon) {
            const base = await loadOwnRibbon(client, LAB.name);
            const { solution } = state();
            const history = createHistory(createFakeLocalStore(), "other");
            const { kind } = await publishRibbon(
                { client, actions: fake, history, wait, onStep: () => {} },
                { solutionId: solution!.id, base, draft: change(base) },
            );
            if (kind !== "written") throw new Error(kind);
        },
        settled: () => vi.waitFor(() => expect([state().bar.status, state().findings.status]).toEqual(["ready", "ready"])),
    };
}

describe("publishing from the window", () => {
    it("shows each step, and then the draft is what the environment and the bar hold", async () => {
        const lab = await setup();
        lab.rename("Uno");
        const publish = lab.publishState().publish();
        expect(lab.publishing().result).toBeNull();
        await publish;
        expect(lab.verdict()).toBe("proven");
        expect(lab.publishing().steps.map(({ step }) => step)).toEqual(["check", "backup", "import", "publish", "refresh", "prove"]);
        expect(lab.publishing().steps.every(({ since, until }) => until !== null && until >= since)).toBe(true);
        expect(lab.state().edits).toBeNull();
        expect(lab.labelOf(lab.own())).toBe("Uno");
        expect(lab.labelOf(await lab.stored())).toBe("Uno");
        await lab.settled();
        const { bar } = lab.state();
        expect(bar.status === "ready" && bar.value.groups[0]!.list.controls.find(({ id }) => id === R1.id)?.label).toBe("Uno");
    });

    it("keeps what the user changes meanwhile, and undo ends at the published state", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.holdActions();
        const publish = lab.publishState().publish();
        lab.rename("Tre", R3);
        // Nothing starts beside a running publish.
        await lab.publishState().publish();
        lab.releaseActions();
        await publish;
        expect(lab.labelOf(lab.own())).toBe("Uno");
        expect(lab.labelOf(lab.own(), R3)).toBe("Drei");
        expect(lab.labelOf(lab.draft(), R3)).toBe("Tre");
        lab.state().undo();
        expect(lab.state().edits).toBeNull();
        expect(lab.labelOf(lab.draft())).toBe("Uno");
    });

    it("keeps a change that was taken back meanwhile as the next draft", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.holdActions();
        const publish = lab.publishState().publish();
        lab.state().undo();
        lab.releaseActions();
        await publish;
        expect(lab.labelOf(lab.own())).toBe("Uno");
        expect(lab.labelOf(lab.draft())).toBe("Eins & <Zwei>");
        expect(changesBetween(lab.own(), lab.draft())).toHaveLength(2);
    });

    it("reaches a table that is no longer open", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.holdActions();
        const publish = lab.publishState().publish();
        lab.rename("Tre", R3);
        await lab.state().openTable({ ...LAB, name: "account" }, "form");
        lab.releaseActions();
        await publish;
        expect(lab.state()).toMatchObject({ table: { name: "account" }, edits: null });
        await lab.state().openTable(LAB, "form");
        expect(changesBetween(lab.own(), lab.draft()).map(({ part }) => part.id)).toEqual(["cmdkit.lab.R3.CustomAction", "cmdkit.lab.R3.Label"]);
        expect(changesBetween(lab.own(), await lab.stored())).toEqual([]);
    });

    it("goes back to the state before, by the same way", async () => {
        const lab = await setup();
        const before = lab.own();
        lab.rename("Uno");
        lab.state().deleteButton(R3);
        await lab.publishState().publish();
        lab.publishState().dismiss();
        expect(lab.publishState().publishing).toBeNull();
        lab.state().replaceDraft(before);
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        expect(changesBetween(before, await lab.stored())).toEqual([]);
    });

    it("keeps the draft when nothing was sent, and can send it again", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.refuse((name) => name === "ImportSolution");
        await lab.publishState().publish();
        expect(lab.publishing()).toMatchObject({ result: { kind: "failed", step: "import", message: "ImportSolution was refused." }, isStored: false });
        expect(lab.labelOf(lab.own())).toBe("Eins & <Zwei>");
        expect(lab.labelOf(lab.draft())).toBe("Uno");
        lab.refuse(() => false);
        await lab.publishState().retry();
        expect(lab.verdict()).toBe("proven");
        expect(lab.state().edits).toBeNull();
    });

    it("knows that the draft is in the environment although a later step broke off", async () => {
        const lab = await setup();
        lab.rename("Uno");
        const before = lab.own();
        // The first import works, the second one, which renews the app, does not.
        let imports = 0;
        lab.refuse((name) => name === "ImportSolution" && imports++ > 0);
        await lab.publishState().publish();
        expect(lab.publishing()).toMatchObject({ result: { kind: "failed", step: "refresh" }, isStored: true });
        expect(lab.labelOf(lab.own())).toBe("Uno");
        lab.refuse(() => false);
        lab.state().replaceDraft(before);
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
    });

    it("does not forget what was sent and stored when the next try fails", async () => {
        const lab = await setup();
        const before = lab.own();
        lab.world.appRefreshes = false;
        lab.rename("Uno");
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("missing");
        lab.setOffline(true);
        await lab.publishState().retry();
        expect(lab.publishing()).toMatchObject({ result: { kind: "failed", step: "check", message: "No connection." }, isStored: true, wasSent: true });
        lab.setOffline(false);
        lab.world.appRefreshes = true;
        lab.state().replaceDraft(before);
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        expect(changesBetween(before, await lab.stored())).toEqual([]);
    });

    it.each(["ImportSolution", "PublishXml"])("does not take its own draft for the one of somebody else when it arrives late: %s", async (name) => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loseAnswerTo(name);
        await lab.publishState().publish();
        expect(lab.publishing()).toMatchObject({ result: { kind: "failed", message: "504" }, isStored: false, wasSent: true });
        lab.publishState().dismiss();
        lab.loseAnswerTo("");
        await lab.finishLate();
        lab.rename("Tre", R3);
        lab.rename("Due");
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        const stored = await lab.stored();
        expect([lab.labelOf(stored), lab.labelOf(stored, R3)]).toEqual(["Due", "Tre"]);
        expect(lab.state().edits).toBeNull();
    });

    it("knows the first half of its own publish in two steps", async () => {
        const lab = await setup();
        const title = '<Title description="Eins" languagecode="1031" />';
        lab.state().replaceDraft(edited(lab.own(), R1_LABEL, "</Titles>", `${title}</Titles>`));
        await lab.publishState().publish();
        // Taking a language out needs two publishes. The answer to the first one gets lost.
        lab.state().replaceDraft(edited(lab.own(), R1_LABEL, title, ""));
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        expect(lab.publishing()).toMatchObject({ result: { kind: "failed" }, isStored: false });
        lab.loseAnswerTo("");
        await lab.finishLate();
        lab.rename("Uno");
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        expect(changesBetween(lab.own(), await lab.stored())).toEqual([]);
        expect(textsOf(await lab.stored(), R1, "LabelText")).toEqual([{ language: "1033", text: "Uno" }]);
    });

    it("brings the old state back, also when the table was read again before the own draft arrived", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        lab.publishState().dismiss();
        lab.loseAnswerTo("");
        lab.state().undo();
        await lab.state().openTable(LAB, "form");
        await lab.finishLate();
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        expect(lab.labelOf(await lab.stored())).toBe("Eins & <Zwei>");
        // Now nothing is in doubt any more, so there is nothing to send.
        lab.publishState().dismiss();
        await lab.publishState().publish();
        expect(lab.publishState().publishing).toBeNull();
    });

    it.each([
        ["again", (state: PublishState) => state.retry()],
        [
            "from the draft",
            (state: PublishState) => {
                state.dismiss();
                return state.publish();
            },
        ],
    ])("does not forget a draft on its way when bringing the old state back fails too, and tries %s", async (_how, again) => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        lab.publishState().dismiss();
        lab.loseAnswerTo("");
        lab.state().undo();
        // Dataverse takes no second import while the first one is still running.
        lab.refuse((name) => name === "ImportSolution");
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("failed");
        lab.refuse(() => false);
        await lab.finishLate();
        expect(lab.labelOf(await lab.stored())).toBe("Uno");
        await again(lab.publishState());
        expect(lab.verdict()).toBe("proven");
        expect(lab.labelOf(await lab.stored())).toBe("Eins & <Zwei>");
    });

    it("sends nothing when the window works on another environment by now", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loadEnvironment.mockResolvedValue({ ...lab.environment, url: "https://production.example" });
        await lab.publishState().publish();
        expect(lab.publishing()).toMatchObject({ result: { kind: "otherEnvironment" }, steps: [], isStored: false });
        expect(lab.labelOf(await lab.stored())).toBe("Eins & <Zwei>");
    });
});

describe("somebody else has published", () => {
    const conflict = async (lab: Awaited<ReturnType<typeof setup>>) => {
        await lab.publishState().publish();
        const { result } = lab.publishing();
        if (result?.kind !== "conflict") throw new Error(result?.kind);
        return result;
    };

    it("and the own changes go on top of theirs", async () => {
        const lab = await setup();
        lab.rename("Uno");
        await lab.publishElsewhere((ribbon) => without(ribbon, "cmdkit.lab.R2."));
        lab.state().startFrom(LAB, await conflict(lab), "keep");
        await lab.settled();
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        const stored = await lab.stored();
        expect(lab.labelOf(stored)).toBe("Uno");
        expect(stored.parts.some(({ id }) => id.startsWith("cmdkit.lab.R2."))).toBe(false);
    });

    it("on top of an own publish that arrived late, and only the rest is still to be published", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        lab.loseAnswerTo("");
        await lab.finishLate();
        await lab.publishElsewhere((ribbon) => without(ribbon, "cmdkit.lab.R2."));
        lab.rename("Tre", R3);
        expect(lab.state().startFrom(LAB, await conflict(lab), "keep")).toBe(true);
        expect(changesBetween(lab.own(), lab.draft()).map(({ part }) => part.id)).toEqual(["cmdkit.lab.R3.CustomAction", "cmdkit.lab.R3.Label"]);
        lab.rename("Drei", R3);
        await lab.settled();
        lab.rename("Tre", R3);
        await lab.publishState().publish();
        expect(lab.verdict()).toBe("proven");
        const stored = await lab.stored();
        expect([lab.labelOf(stored), lab.labelOf(stored, R3)]).toEqual(["Uno", "Tre"]);
    });

    it("and a late own change that was taken back meanwhile is named as a change", async () => {
        const lab = await setup();
        lab.rename("Uno");
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        lab.loseAnswerTo("");
        await lab.finishLate();
        await lab.publishElsewhere((ribbon) => without(ribbon, "cmdkit.lab.R2."));
        lab.state().undo();
        lab.rename("Tre", R3);
        const states = await conflict(lab);
        expect(changesBetween(states.base, states.current).every(({ part }) => part.id.startsWith("cmdkit.lab.R2."))).toBe(true);
        expect(lab.state().startFrom(LAB, states, "keep")).toBe(true);
        expect(changesBetween(lab.own(), lab.draft()).map(({ part }) => part.id)).toEqual([R1.action, R3.action, R1_LABEL, "cmdkit.lab.R3.Label"]);
        expect(lab.labelOf(lab.draft())).toBe("Eins & <Zwei>");
    });

    it("on top of the first half of an own publish in two steps", async () => {
        const lab = await setup();
        const title = '<Title description="Eins" languagecode="1031" />';
        lab.state().replaceDraft(edited(lab.own(), R1_LABEL, "</Titles>", `${title}</Titles>`));
        await lab.publishState().publish();
        lab.state().replaceDraft(edited(lab.own(), R1_LABEL, title, ""));
        const wanted = lab.draft();
        lab.loseAnswerTo("PublishXml");
        await lab.publishState().publish();
        lab.loseAnswerTo("");
        await lab.finishLate();
        await lab.publishElsewhere((ribbon) => without(ribbon, "cmdkit.lab.R2."));
        const states = await conflict(lab);
        expect(changesBetween(states.base, states.current).every(({ part }) => part.id.startsWith("cmdkit.lab.R2."))).toBe(true);
        expect(lab.state().startFrom(LAB, states, "keep")).toBe(true);
        await lab.settled();
        await lab.publishState().publish();
        // The first half shows the same words in the bar.
        expect(lab.verdict()).toBe("notVisible");
        expect(lab.publishing().result).toMatchObject({ proof: { app: { missing: [], unseen: [{ id: R1_LABEL }] } } });
        expect(changesBetween(without(wanted, "cmdkit.lab.R2."), await lab.stored())).toEqual([]);
    });

    it("and the own changes stay when they do not fit, until the user drops them", async () => {
        const lab = await setup();
        lab.rename("Uno");
        await lab.publishElsewhere((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "One"));
        const states = await conflict(lab);
        expect(lab.state().startFrom(LAB, states, "keep")).toBe(false);
        expect(lab.labelOf(lab.draft())).toBe("Uno");
        lab.state().startFrom(LAB, states, "drop");
        expect(lab.state().edits).toBeNull();
        expect(lab.labelOf(lab.own())).toBe("One & <Zwei>");
    });
});

it("starts afresh with a table whose changes the user has all taken back", async () => {
    const lab = await setup();
    lab.rename("Uno");
    lab.state().replaceDraft(lab.own());
    expect(lab.state().edits).not.toBeNull();
    await lab.publishElsewhere((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "One"));
    await lab.state().openTable(LAB, "form");
    expect(lab.state().edits).toBeNull();
    expect(lab.labelOf(lab.own())).toBe("One & <Zwei>");
});
