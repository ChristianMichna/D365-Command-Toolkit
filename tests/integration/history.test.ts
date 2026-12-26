import { describe, expect, it } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import type { DataverseClient, LocalStore } from "../../src/core/ports";
import type { AppMetadata } from "../../src/core/ribbon/appBar";
import { ribbonOf } from "../../src/core/ribbon/history";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { button, edited, withParts, without } from "../support/drafts";
import {
    action,
    historyKey,
    inExportMenu,
    type Circumstances,
    LAB,
    movingMenu,
    proofOf,
    publish,
    PROVEN,
    replacingMenu,
    type Change,
    type Actions,
} from "../support/publishing";

const titled =
    (title: string): Change =>
    (ribbon) =>
        edited(ribbon, "cmdkit.lab.R1.Label", 'description="[^"]*"', `description="${title}"`);
const withNew: Change = (ribbon) => withParts(ribbon, ...button("own.New", "New"));
const HIDE_FLOW = { kind: "HideCustomAction", id: "cmdkit.lab.HideFlow" };
const stuck = { meddle: (world: { appRefreshes?: boolean }) => void (world.appRefreshes = false) };

type Published = Awaited<ReturnType<typeof publish>>;
const versionsOf = async ({ history }: Published) => (await history.load(LAB.name)).map(({ number, state }) => `${number} ${state}`);
const isSame = (a: OwnRibbon, b: OwnRibbon) => !changesBetween(a, b).length;

/** The connection is lost once, before this action reaches Dataverse or after it is done. The first one is number 1. */
function breakingAt(lost: number, when: "before" | "after" = "before") {
    let count = 0;
    const send = async (request: () => Promise<unknown>) => {
        const isLost = ++count === lost;
        if (!isLost || when === "after") await request();
        if (isLost) throw new Error("Lost.");
    };
    return (actions: Actions): Actions => ({
        execute: (name, parameters) => send(() => actions.execute(name, parameters)),
        transact: (requests) => send(() => actions.transact!(requests)),
    });
}
/** An app with a title nobody published. */
const showOldTitle = (world: FakeWorld) => void ((world.bars.Form as { Labels: Array<{ Value: string }> }).Labels[0]!.Value = "Old");

const FORM = "Mscrm.Form.cmdkit_lab";
type Entries = Record<string, Record<string, object>>;
interface RawForm {
    Commands: Entries;
    HideCustomActions: Entries;
    Layout: { Tabs: { Tab: [{ Groups: { Group: Array<{ Id: string; Controls: { Items: object[] } }> } }] } };
}
/** Changes what the app gets for the form, such as things from other ribbons, which the fake does not know. */
const withForm =
    (change: (form: RawForm, groups: RawForm["Layout"]["Tabs"]["Tab"][0]["Groups"]) => void) =>
    (client: DataverseClient): DataverseClient => ({
        async getJson(url) {
            const answer = await client.getJson(url);
            if (!url.startsWith("GetClientMetadata") || !decodeURIComponent(url).includes('["Form"]')) return answer;
            const data = JSON.parse((answer as { Metadata: string }).Metadata) as { Ribbons: [RawForm] };
            change(data.Ribbons[0], data.Ribbons[0].Layout.Tabs.Tab[0].Groups);
            return { Metadata: JSON.stringify(data) };
        },
    });

describe("the history of a ribbon", () => {
    it("keeps the original and every published state", async () => {
        const first = await publish(titled("Uno"));
        const second = titled("Dos")(first.draft);
        expect(await first.run(first.draft, second)).toEqual(PROVEN);
        expect(await versionsOf(first)).toEqual(["1 original", "2 proven", "3 proven"]);
        const versions = await first.history.load(LAB.name);
        expect([first.base, first.draft, second].every((state, index) => isSame(state, ribbonOf(versions[index]!)))).toBe(true);
        expect(versions.every(({ savedAt }) => Math.abs(Date.parse(savedAt) - Date.now()) < 60_000)).toBe(true);
    });

    it("brings the original back, which is a new version", async () => {
        const published = await publish((ribbon) => withNew(without(ribbon, "cmdkit.lab.R2.")));
        const [original] = await published.history.load(LAB.name);
        expect(await published.run(published.draft, ribbonOf(original!))).toEqual(PROVEN);
        expect(isSame(published.base, await published.stored())).toBe(true);
        expect(await versionsOf(published)).toEqual(["1 original", "2 proven", "3 proven"]);
    });

    it("keeps what somebody else has published in the meantime", async () => {
        const published = await publish(titled("Uno"));
        published.world.tables.ribbondiffs = published.world.tables.ribbondiffs!.filter(({ diffid }) => diffid !== "cmdkit.lab.HideFlow");
        const theirs = await published.stored();
        await published.run(theirs, titled("Dos")(theirs));
        expect(await versionsOf(published)).toEqual(["1 original", "2 proven", "3 found", "4 proven"]);
        expect(isSame(theirs, ribbonOf((await published.history.load(LAB.name))[2]!))).toBe(true);
    });

    it("sends nothing when the current state cannot be kept", async () => {
        const full: LocalStore = { ...createFakeLocalStore(), set: () => Promise.reject(new Error("The disk is full.")) };
        const { result, sent } = await publish(titled("Uno"), { store: full });
        expect(result).toMatchObject({ kind: "failed", step: "backup", message: "The disk is full." });
        expect(sent).toEqual([]);
    });

    it.each([["text"], [[{ number: 1 }]], [[{ number: 1, savedAt: "", state: "unknown", file: "" }]]])(
        "sends nothing and overwrites nothing when the history cannot be read: %j",
        async (stored) => {
            const store = { get: () => Promise.resolve(stored), set: () => Promise.reject(new Error("Overwritten")) };
            const { result, sent } = await publish(titled("Uno"), { store });
            expect(result).toMatchObject({ kind: "failed", step: "backup", message: "The history of cmdkit_lab cannot be read." });
            expect(sent).toEqual([]);
        },
    );

    it.each([
        ["import", 1],
        ["publish", 2],
        ["refresh", 3],
    ])("notes a draft before it is sent, and adds none when a publish that broke off is repeated: %s", async (step, lost) => {
        const broken = await publish(titled("Uno"), { wrapActions: breakingAt(lost) });
        expect(broken.result).toMatchObject({ kind: "failed", step });
        expect(await versionsOf(broken)).toEqual(["1 original", "2 open"]);
        expect(await broken.run(broken.base, broken.draft)).toEqual(PROVEN);
        expect(await versionsOf(broken)).toEqual(["1 original", "2 proven"]);
    });

    it("knows the original although the environment holds the draft already", async () => {
        const broken = await publish(titled("Uno"), { wrapActions: breakingAt(3) });
        await broken.forget();
        expect(await broken.run(broken.base, broken.draft)).toEqual(PROVEN);
        const [original] = await broken.history.load(LAB.name);
        expect(isSame(broken.base, ribbonOf(original!))).toBe(true);
    });

    it("keeps the original as such when it is published again", async () => {
        const again = await publish((ribbon) => ribbon, {
            wrapActions: (actions) => ({ ...actions, execute: () => Promise.resolve({}) }),
            meddle: showOldTitle,
        });
        expect(proofOf(again).verdict).toBe("missing");
        expect(await versionsOf(again)).toEqual(["1 original"]);
    });

    it("does not call a publish failed because its end could not be noted", async () => {
        const store = createFakeLocalStore();
        let left = 1;
        const once: LocalStore = { ...store, set: (key, value) => (left-- > 0 ? store.set(key, value) : Promise.reject(new Error("The disk is full."))) };
        const published = await publish(titled("Uno"), { store: once });
        expect(published.result).toEqual(PROVEN);
        expect(await versionsOf(published)).toEqual(["1 original", "2 open"]);
    });

    it("does not take a draft that never arrived for the state before", async () => {
        const refused = await publish(titled("Uno"), { wrapActions: breakingAt(1) });
        expect(await refused.run(refused.base, titled("Dos")(refused.base))).toEqual(PROVEN);
        expect(await versionsOf(refused)).toEqual(["1 original", "2 open", "3 proven"]);
    });

    it("keeps the original and the newest hundred versions", async () => {
        const store = createFakeLocalStore();
        const published = await publish(titled("Uno"), { store });
        const [original, newest] = await published.history.load(LAB.name);
        const many = Array.from({ length: 120 }, (_, index) => ({ ...newest!, number: index + 2 }));
        await store.set(historyKey, [original!, ...many]);
        await published.run(published.draft, titled("Dos")(published.draft));
        const versions = await published.history.load(LAB.name);
        expect(versions).toHaveLength(101);
        expect(versions[0]).toEqual(original);
        expect(versions.at(-1)).toMatchObject({ number: 122, state: "proven" });
    });
});

describe("a change that did not reach the app is not forgotten", () => {
    it("when another change is published after it", async () => {
        const first = await publish(withNew, stuck);
        expect(proofOf(first).verdict).toBe("missing");
        const next = { result: await first.run(first.draft, titled("Dos")(first.draft)) };
        expect(proofOf(next).app?.missing).toContainEqual(action("own.New"));
        expect(await versionsOf(first)).toEqual(["1 original", "2 missing", "3 missing"]);
    });

    it.each(["base", "draft"] as const)("until the app has it, and the retry begins with the %s", async (start) => {
        const first = await publish(withNew, stuck);
        first.world.appRefreshes = true;
        expect(await first.run(first[start], first.draft)).toEqual(PROVEN);
        expect(await versionsOf(first)).toEqual(["1 original", "2 proven"]);
    });

    it("and a retry does not complain about old parts the app never shows", async () => {
        const unused = '<EnableRule Id="own.Unused"><FormStateRule State="Create" /></EnableRule>';
        const first = await publish(withNew, { ...stuck, earlier: (ribbon) => withParts(ribbon, unused) });
        first.world.appRefreshes = true;
        expect(await first.run(first.draft, first.draft)).toEqual(PROVEN);
    });

    it.each<[string, Pick<Circumstances, "wrapActions">, Change]>([
        ["another change follows", {}, titled("Uno")],
        ["another change follows and the answer to the last import was lost", { wrapActions: breakingAt(3, "after") }, titled("Uno")],
        ["the same follows and the answer to the last import was lost", { wrapActions: breakingAt(3, "after") }, (ribbon) => ribbon],
    ])("when it is a button that got lost by the way, which every publish names: %s", async (_what, circumstances, change) => {
        const first = await publish(movingMenu, {
            ...circumstances,
            earlier: (ribbon) => withParts(ribbon, inExportMenu.replace(/Sequence="\d+"/, 'Sequence="5"')),
        });
        const second = change(first.draft);
        const named = { verdict: "notVisible", app: { missing: [], unseen: [action("own.Export")] } };
        expect(proofOf({ result: await first.run(first.draft, second) })).toMatchObject(named);
        expect(proofOf({ result: await first.run(second, titled("Dos")(second)) })).toMatchObject(named);
    });

    it("when the state before comes back, and nothing of the change may be left then", async () => {
        const first = await publish((ribbon) => withNew(without(ribbon, "cmdkit.lab.R2.")));
        first.world.appRefreshes = false;
        const second = without(first.draft, "own.New.");
        expect(proofOf({ result: await first.run(first.draft, second) }).app?.missing).toContainEqual(action("own.New"));
        // The app has never changed, so it shows the right thing again.
        expect(await first.run(second, first.draft)).toEqual(PROVEN);
    });

    it("when a button got lost with a menu that another one has replaced", async () => {
        const first = await publish(replacingMenu, { earlier: (ribbon) => withParts(ribbon, inExportMenu.replace(/Sequence="\d+"/, 'Sequence="5"')) });
        const second = titled("Uno")(first.draft);
        expect(proofOf({ result: await first.run(first.draft, second) }).app?.unseen).toEqual([action("own.Export")]);
        // From then on it is a button the app has never shown.
        expect(proofOf({ result: await first.run(second, titled("Dos")(second)) })).toMatchObject({ verdict: "proven" });
    });

    it.each<[string, Change, { missing: object[]; unseen?: object[] }]>([
        ["is named when something else changes", titled("Uno"), { missing: [], unseen: [HIDE_FLOW] }],
        ["is missing when it is new", (ribbon) => edited(ribbon, HIDE_FLOW.id, "SaveAndClose", "Delete"), { missing: [HIDE_FLOW] }],
    ])("but a hidden button of Microsoft that the app has always shown %s", async (_what, change, app) => {
        const published = await publish(change, {
            wrapClient: withForm((form, groups) => {
                for (const { Location } of Object.values(form.HideCustomActions[LAB.name]!) as Array<{ Location: string }>)
                    groups.Group[0]!.Controls.Items.push({ Id: Location, ControlType: "Button" });
            }),
        });
        expect(proofOf(published)).toMatchObject({ app });
        const again = proofOf({ result: await published.run(published.draft, published.draft) });
        expect(again.app).toMatchObject({ missing: app.missing, unseen: app.missing.length ? [] : (expect.arrayContaining([HIDE_FLOW]) as unknown) });
    });

    it("but a hidden button of Microsoft is missing when the app shows it only now", async () => {
        let looks = 0;
        const showing = withForm((form, groups) => {
            const [{ Location }] = Object.values(form.HideCustomActions[LAB.name]!) as [{ Location: string }];
            if (++looks > 1) groups.Group[0]!.Controls.Items.push({ Id: Location, ControlType: "Button" });
        });
        expect(proofOf(await publish(titled("Uno"), { wrapClient: showing })).app?.missing).toEqual([HIDE_FLOW]);
    });

    it("but a hidden button of Microsoft is missing when another bar shows it only now", async () => {
        // The id of this one does not tell the bar.
        const Location = "Contoso.Shared.Button";
        const hide = `<HideCustomAction HideActionId="own.HideShared" Location="${Location}" />`;
        let looks = 0;
        const showing = (client: DataverseClient): DataverseClient => ({
            async getJson(url) {
                const answer = await client.getJson(url);
                const bar = /\["(Form|HomePageGrid)"\]/.exec(decodeURIComponent(url))?.[1];
                if (!url.startsWith("GetClientMetadata") || !bar) return answer;
                const data = JSON.parse((answer as { Metadata: string }).Metadata) as { Ribbons: [RawForm] };
                data.Ribbons[0].HideCustomActions = { [LAB.name]: { "own.HideShared": { Location, SolutionUniqueName: "Active" } } };
                if (bar === "Form" || ++looks > 1)
                    data.Ribbons[0].Layout.Tabs.Tab[0].Groups.Group[0]!.Controls.Items.push({ Id: Location, ControlType: "Button" });
                return { Metadata: JSON.stringify(data) };
            },
        });
        const published = await publish(titled("Uno"), { earlier: (ribbon) => withParts(ribbon, hide), wrapClient: showing });
        expect(proofOf(published).app?.missing).toEqual([{ kind: "HideCustomAction", id: "own.HideShared" }]);
    });

    it("but a hidden button of Microsoft is missing when the bar that shows it does not know that it is hidden", async () => {
        const hide = '<HideCustomAction HideActionId="own.HideEdit" Location="Mscrm.HomepageGrid.cmdkit_lab.Edit" />';
        const published = await publish(titled("Uno"), {
            earlier: (ribbon) => withParts(ribbon, hide),
            meddle: (world) => world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.cmdkit_lab.Edit" }),
            wrapClient: (client) => ({
                async getJson(url) {
                    const answer = await client.getJson(url);
                    if (!decodeURIComponent(url).includes('["HomePageGrid"]')) return answer;
                    const data = JSON.parse((answer as { Metadata: string }).Metadata) as { Ribbons: [RawForm] };
                    data.Ribbons[0].HideCustomActions[LAB.name] = {};
                    data.Ribbons[0].Layout.Tabs.Tab[0].Groups.Group[0]!.Controls.Items.push({ Id: "Mscrm.HomepageGrid.cmdkit_lab.Edit" });
                    return { Metadata: JSON.stringify(data) };
                },
            }),
        });
        expect(proofOf(published).app?.missing).toEqual([{ kind: "HideCustomAction", id: "own.HideEdit" }]);
    });

    it.each<[string, Change, object]>([
        ["is named when something else changes", titled("Uno"), { missing: [], unseen: [action("cmdkit.lab.R2")] }],
        [
            "is missing when it changes itself",
            (ribbon) => edited(ribbon, "cmdkit.lab.R2.CustomAction", 'LabelText="[^"]*"', 'LabelText="Other"'),
            { missing: [action("cmdkit.lab.R2")] },
        ],
    ])("but a button the app has never shown %s", async (_what, change, app) => {
        const published = await publish(change, {
            wrapClient: withForm((_form, groups) => {
                for (const { Controls } of groups.Group)
                    Controls.Items = Controls.Items.filter((item) => !JSON.stringify(item).includes("cmdkit.lab.R2.Button"));
            }),
        });
        expect(proofOf(published)).toMatchObject({ app });
    });

    it("when the app has an old button without its command", async () => {
        const wrapClient = withForm((form) => delete form.Commands[LAB.name]!["cmdkit.lab.R2.Command"]);
        const missing = [{ kind: "CommandDefinition", id: "cmdkit.lab.R2.Command" }];
        expect(proofOf(await publish(titled("Uno"), { wrapClient })).app).toMatchObject({ missing });
    });

    it("when the app stopped at the step before a text without a language", async () => {
        const german = '<Title description="Eins" languagecode="1031" />';
        const first = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", german, ""), {
            earlier: (ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", `${german}</Titles>`),
            wrapActions: breakingAt(5),
        });
        expect(first.result).toMatchObject({ kind: "failed", step: "refresh" });
        first.world.appRefreshes = false;
        expect(proofOf({ result: await first.run(first.draft, first.draft) }).app?.missing).toEqual([action("cmdkit.lab.R1")]);
        first.world.appRefreshes = true;
        expect(proofOf({ result: await first.run(first.draft, first.draft) }).app?.missing).toEqual([]);
    });

    describe("when something is wrong in the app that nobody has just changed", () => {
        const R2 = { kind: "LocLabel", id: "cmdkit.lab.R2.Label" };
        const german = '<Title description="Eins" languagecode="1031" />';
        const withOldText = ({ world }: Published) => {
            world.appRefreshes = false;
            (world.bars.Form as AppMetadata).Labels!.find((label) => label.LabelColumnName === R2.id)!.Value = "Old";
        };

        it("the same publish says so every time", async () => {
            const first = await publish(titled("Uno"));
            withOldText(first);
            for (let time = 1; time <= 3; time++)
                expect(proofOf({ result: await first.run(first.draft, first.draft) }), `${time}`).toMatchObject({ app: { missing: [R2] } });
        });

        it("the next change does not hide it", async () => {
            const first = await publish(titled("Uno"));
            withOldText(first);
            await first.run(first.draft, first.draft);
            expect(proofOf({ result: await first.run(first.draft, titled("Dos")(first.draft)) }).app?.missing).toContainEqual(R2);
        });

        it("a computer without a history names it with every change", async () => {
            const first = await publish(titled("Uno"));
            withOldText(first);
            await first.forget();
            await first.run(first.draft, first.draft);
            const second = titled("Dos")(first.draft);
            expect(proofOf({ result: await first.run(first.draft, second) }).app?.missing).toContainEqual(R2);
            // The app still has the first title, so this change shows nothing new.
            expect(proofOf({ result: await first.run(second, first.draft) }).app?.missing).toEqual([R2]);
        });

        it("a change somebody else has made and taken back does not hide it", async () => {
            const first = await publish(titled("Uno"));
            withOldText(first);
            const row = first.world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.HideFlow")!;
            first.world.tables.ribbondiffs!.splice(first.world.tables.ribbondiffs!.indexOf(row), 1);
            const theirs = await first.stored();
            expect(proofOf({ result: await first.run(theirs, first.draft) }).app?.missing).toEqual([R2]);
        });

        it("a publish in two steps before it does not hide it", async () => {
            const first = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", german, ""), {
                earlier: (ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", `${german}</Titles>`),
            });
            expect(proofOf({ result: await first.run(first.draft, first.draft) })).toMatchObject({ verdict: "notVisible", app: { isRepeat: true } });
            withOldText(first);
            expect(proofOf({ result: await first.run(first.draft, first.draft) }).app?.missing).toEqual([R2]);
        });
    });

    it("but does not turn a proven version into a doubtful one when it is published again", async () => {
        const first = await publish(titled("Uno"));
        expect(proofOf({ result: await first.run(first.draft, first.draft) }).verdict).toBe("notVisible");
        expect(await versionsOf(first)).toEqual(["1 original", "2 proven"]);
    });
});

describe("what other ribbons do is not taken for a change that did not arrive", () => {
    const inShared = (diffid: string, rdx: string) => ({ ismanaged: false, entity: null, diffid, rdx: rdx.replaceAll("cmdkit_lab", "{!EntityLogicalName}") });

    it("when parts of the table move to the ribbon for all tables", async () => {
        const [shownAction, command, enable, label] = button("own.New", "New") as [string, string, string, string];
        const hide = `<HideCustomAction HideActionId="own.Hide" Location="${FORM}.Delete" />`;
        const moved = await publish((ribbon) => without(ribbon, "own."), {
            earlier: (ribbon) => withParts(ribbon, shownAction, command, enable, label, hide),
            meddle({ tables }) {
                tables.ribbondiffs!.push(inShared("own.Hide", hide), inShared("own.New.CustomAction", shownAction));
                tables.ribboncommands!.push({ ismanaged: false, entity: null, command: "own.New.Command", commanddefinition: command });
            },
            // The app marks what all tables have like the own parts of the table.
            wrapClient: withForm((form, groups) => {
                const own = { SolutionUniqueName: "Active" };
                (form.Commands[LAB.name] ??= {})["own.New.Command"] = { EnableRules: [], DisplayRules: [], Actions: [], ...own };
                (form.HideCustomActions[LAB.name] ??= {})["own.Hide"] = { Location: `${FORM}.Delete`, ...own };
                groups.Group[0]!.Controls.Items.push({ Id: "own.New.Button", Command: "own.New.Command", ...own });
            }),
        });
        const unseen = [action("own.New"), { kind: "HideCustomAction", id: "own.Hide" }, { kind: "CommandDefinition", id: "own.New.Command" }];
        expect(proofOf(moved)).toMatchObject({ verdict: "notVisible", app: { missing: [], unseen: expect.arrayContaining(unseen) as unknown } });
        expect(await moved.run(moved.draft, titled("Uno")(moved.draft))).toEqual(PROVEN);
    });

    it.each<[string, Change, string]>([
        ["a command of all tables that Dataverse keeps from the app", (ribbon) => ribbon, "notVisible"],
        ["its own command in the place of such a one", (ribbon) => withParts(ribbon, ...button("own.Old", "Old").slice(1)), "missing"],
    ])("when an own button that is not in the app has %s", async (_what, change, verdict) => {
        const [shownAction, command] = button("own.Old", "Old") as [string, string];
        const hiddenCommand = command.replace("<DisplayRules />", '<DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules>');
        const published = await publish((ribbon) => change(withParts(ribbon, shownAction.replace("$LocLabels:own.Old.Label", "Old"))), {
            meddle: ({ tables }) =>
                void tables.ribboncommands!.push({ ismanaged: false, entity: null, command: "own.Old.Command", commanddefinition: hiddenCommand }),
            wrapClient: withForm((_form, groups) => {
                for (const { Controls } of groups.Group) Controls.Items = Controls.Items.filter((item) => !JSON.stringify(item).includes("own.Old.Button"));
            }),
        });
        expect(proofOf(published)).toMatchObject({ verdict, app: { [verdict === "missing" ? "missing" : "unseen"]: [action("own.Old")] } });
    });

    it("but a part of the ribbon for all tables that cannot be read stops the publish before anything is sent", async () => {
        const { result, sent } = await publish(titled("Uno"), { meddle: ({ tables }) => void tables.ribbondiffs!.push(inShared("odd", '<Odd Id="odd" />')) });
        const message = 'The ribbon part "odd" of all tables cannot be read: <Odd> is not known.';
        expect(result).toMatchObject({ kind: "failed", step: "check", message });
        expect(sent).toEqual([]);
    });

    it.each(["Microsoft", "the ribbon for all tables"])("when %s hides a group with own buttons in it", async (who) => {
        const Location = `${FORM}.MainTab.Save`;
        const first = await publish(titled("Uno"), {
            wrapActions: breakingAt(3),
            meddle({ tables }) {
                if (who !== "Microsoft") tables.ribbondiffs!.push(inShared("x", `<HideCustomAction HideActionId="x" Location="${Location}" />`));
            },
            wrapClient: withForm((form, groups) => {
                groups.Group = groups.Group.filter(({ Id }) => !Id.endsWith(Location));
                if (who === "Microsoft") (form.HideCustomActions[LAB.name] ??= {}).x = { Location, SolutionUniqueName: "System" };
            }),
        });
        expect(first.result).toMatchObject({ kind: "failed", step: "refresh" });
        expect(proofOf({ result: await first.run(first.draft, titled("Dos")(first.draft)) }).app?.missing).toEqual([]);
    });
});
