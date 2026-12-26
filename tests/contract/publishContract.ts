/**
 * What an environment must do when the tool publishes, whether it is the in-memory fake or a live one. It changes the lab
 * table `cmdkit_lab` and puts it back.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { DataverseClient, DataverseRemover, DataverseRows, DataverseWriter } from "../../src/core/ports";
import { loadAdded, removeAdded, type Added } from "../../src/core/added";
import { installPage, loadAppAccess } from "../../src/core/openApp";
import { entriesIn, everyControl, IN_EVERY_COMMAND, loadAppData, loadOriginals, rawControls, ribbonId, type AppBar } from "../../src/core/ribbon/appBar";
import { proveInApp } from "../../src/core/ribbon/appProof";
import { addButton, removeCondition, setAction, withCommandChanged } from "../../src/core/ribbon/commandEditing";
import { addCondition, FORM_STATE_DEMANDS, makeCondition, type Demand, type SingleDemand } from "../../src/core/ribbon/conditionEditing";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { setImage, setText } from "../../src/core/ribbon/editing";
import { hide, showAgain } from "../../src/core/ribbon/hiding";
import { locationOf, sameBar } from "../../src/core/ribbon/location";
import { iconOf } from "../../src/core/ribbon/icon";
import { restyle, withoutRestyling } from "../../src/core/ribbon/restyling";
import { createHistory, ribbonOf } from "../../src/core/ribbon/history";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { modernChanges } from "../../src/core/ribbon/modernProof";
import { loadTitles, titlesRequest } from "../../src/core/ribbon/modernTexts";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { loadOwnRibbon, loadSharedParts, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { movableIn, moveAny, takenOriginals, withoutOwnVersion, withOwnVersion } from "../../src/core/ribbon/movingOriginals";
import { deleteButton, moveButton, setApp, type Place } from "../../src/core/ribbon/placing";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { mapInside, mapParts } from "../../src/core/ribbon/ribbonEdits";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { addTable, loadMissingTables, loadSolutions, loadTables } from "../../src/core/solutions";
import { collectionUrl, getRows } from "../../src/core/webApi";
import { WHOLE_APP } from "../../src/core/ribbon/wholeApp";
import { parseXml, type XmlElement } from "../../src/core/xml/xml";
import { loadIconNames, loadPictures, uploadIcon } from "../../src/core/webResources";
import { asInApp } from "../support/bars";
import { filledIn } from "../../src/core/ribbon/parameters";
import { button, edited, EVERY_KIND, hiddenGroup, menu, mixedMenu, mixedOrder, moved, overrides, ownGroup, withParts, without } from "../support/drafts";
import type { LiveTools } from "../support/liveDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";

const table = "cmdkit_lab";

export function describePublishContract(
    name: string,
    client: DataverseClient,
    actions: DataverseWriter & DataverseRows & DataverseRemover,
    /** What only the tests need: taking away what they have made. */
    { deletePicture, withEmptySolution }: Pick<LiveTools, "deletePicture" | "withEmptySolution">,
): void {
    describe(`Publish contract: ${name}`, () => {
        let solutionId: string;
        let original: OwnRibbon;
        const history = createHistory(createFakeLocalStore(), name);

        beforeAll(async () => {
            solutionId = (await loadSolutions(client)).find((solution) => solution.name === "cmdkit_lab")!.id;
            original = await loadOwnRibbon(client, table);
        });
        /** Publishes on top of what the environment holds, and expects every change to be found, but for those the app cannot show. */
        const publish = async (change: (current: OwnRibbon) => OwnRibbon, unseen: string[] = [], place = { table, solutionId }) => {
            const { solutionId } = place;
            const base = await loadOwnRibbon(client, place.table);
            const draft = change(base);
            const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
            const result = await publishRibbon({ client, actions, history, wait, onStep: () => {} }, { solutionId, base, draft });
            expect(result).toMatchObject({ kind: "written", proof: { environment: [], solution: [], app: { missing: [] } } });
            expect(result.kind === "written" && result.proof.app?.unseen.map((part) => part.id).sort()).toEqual(unseen);
        };

        it("brings new, changed, deleted, hidden and no longer hidden buttons and changes to Microsoft's parts into the app", async () => {
            const label = '$&<Title description="Größer &amp; „besser“ 😀" languagecode="1031" />';
            const [action, command, , text] = button("cmdkit.lab.Rights", "Rights");
            const depths = ["None", "Basic", "Local", "Deep", "Global"].flatMap((depth) => [
                `<EntityPrivilegeRule PrivilegeType="Write" PrivilegeDepth="${depth}" />`,
                `<EntityPrivilegeRule PrivilegeType="Write" PrivilegeDepth="${depth}" EntityName="account" />`,
                `<MiscellaneousPrivilegeRule PrivilegeName="Flow" PrivilegeDepth="${depth}" />`,
            ]);
            const rights = [
                action!,
                command!.replace("<DisplayRules />", '<DisplayRules><DisplayRule Id="cmdkit.lab.Rights.Display" /></DisplayRules>'),
                `<DisplayRule Id="cmdkit.lab.Rights.Display">${depths.join("")}</DisplayRule>`,
                '<EnableRule Id="cmdkit.lab.Rights.Enable"><RecordPrivilegeRule PrivilegeType="Write" AppliesTo="PrimaryEntity" /></EnableRule>',
                text!,
            ];
            await publish((current) => {
                const changed = edited(without(without(current, "cmdkit.lab.R2."), "cmdkit.lab.HideFlow"), "cmdkit.lab.R1.Label", "<Title [^>]*>", label);
                const renamed = edited(changed, "cmdkit.lab.R1.Label", 'description="[^"]*"', 'description="Größer &amp; „besser“ 😀"');
                return withParts(
                    renamed,
                    ...button("cmdkit.lab.New", "Neu &lt;1&gt;"),
                    ...rights,
                    menu("cmdkit.lab.Flyout", "A", "B"),
                    ...moved("Mscrm.Form.cmdkit_lab.Assign"),
                    hiddenGroup("Workflow"),
                    ...ownGroup("cmdkit.lab.Group"),
                    ...overrides,
                );
            });
        }, 180_000);

        it("moves a button, takes an entry out of a menu, brings back what Microsoft had and keeps a button of the old client and a missing translation from the app", async () => {
            const oldRule = '<DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules>';
            const [action, command, rule] = button("cmdkit.lab.Old", "Old").map((part) =>
                part.replace("<DisplayRules />", oldRule).replace("$LocLabels:cmdkit.lab.Old.Label", "Old"),
            );
            const old = [action!, command!, rule!];
            // Everybody who uses the app in English sees the id.
            const german = button("cmdkit.lab.German", "Deutsch").map((part) => part.replace('languagecode="1033"', 'languagecode="1031"'));
            await publish(
                (current) => {
                    const elsewhere = edited(current, "cmdkit.lab.New.CustomAction", "MainTab.Save.Controls", "MainTab.Actions.Controls");
                    const shorter = withParts(without(elsewhere, "cmdkit.lab.Flyout."), menu("cmdkit.lab.Flyout", "A"));
                    return withParts(without(without(shorter, "cmdkit.lab.Hide"), "Mscrm."), ...old, ...german);
                },
                ["cmdkit.lab.German.Label", "cmdkit.lab.Old.Command", "cmdkit.lab.Old.CustomAction", "cmdkit.lab.Old.Enable"],
            );
            const form = await loadBar(client, { name: table, displayName: "Command Lab", traits: [] }, "form");
            expect(everyControl(form).find(({ id }) => id === "cmdkit.lab.German.Button")?.label).toBe("$LocLabels:cmdkit.lab.German.Label");
        }, 180_000);

        it("shows edited and new buttons the way the preview of the draft did", async () => {
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const buttonOf = (key: string) => ({ id: `cmdkit.lab.${key}.Button`, action: `cmdkit.lab.${key}.CustomAction` });
            const base = await loadOwnRibbon(client, table);
            const [form, view] = await Promise.all([loadBar(client, lab, "form"), loadBar(client, lab, "view")]);
            const surroundings = await loadSurroundings(client, base);
            let draft = setText(base, buttonOf("R1"), { attribute: "LabelText", language: "1033" }, "Uno", surroundings, ["1033", "1031"]);
            draft = setText(draft, buttonOf("R1"), { attribute: "ToolTipDescription", language: null }, "Says <hello>", surroundings);
            // The label is a text of its own, and gets another language.
            draft = setText(draft, buttonOf("F2"), { attribute: "LabelText", language: "1031" }, "Zwei", surroundings, ["1033", "1031"]);
            // R1 has an icon of Microsoft, R3 a web resource.
            for (const [key, image] of [
                ["R1", "$webresource:cmdkit_/star.svg"],
                ["R3", "Mail"],
                ["V1", "Report"],
                ["V2", null],
            ] as const)
                draft = setImage(draft, buttonOf(key), image);
            // Behind one of Microsoft, between two own ones whose numbers follow each other, and into another group.
            for (const [key, beside] of [
                ["R3", "Mscrm.Form.cmdkit_lab.Save"],
                ["FA", buttonOf("F1").id],
                ["FB", "Mscrm.Form.cmdkit_lab.Close"],
            ] as const)
                draft = moveButton(draft, draftBar(form, base, draft), buttonOf(key), { beside, side: "after" }, surroundings);
            for (const [key, beside] of [
                ["V1", "Mscrm.HomepageGrid.cmdkit_lab.Edit"],
                ["V2", "Mscrm.HomepageGrid.cmdkit_lab.DeleteMenu"],
            ] as const)
                draft = moveButton(draft, draftBar(view, base, draft), buttonOf(key), { beside, side: "after" }, surroundings);
            draft = deleteButton(draft, buttonOf("F4"), surroundings);
            for (const [bar, parameters, rule, beside, demand] of [
                [form, [filledIn("PrimaryControl")], "Mscrm.CanWritePrimary", buttonOf("R1").id, FORM_STATE_DEMANDS.saved],
                [view, EVERY_KIND, "Mscrm.SelectionCountExactlyOne", buttonOf("V3").id, { kind: "selection", minimum: 1, maximum: null, inverted: false }],
            ] as const) {
                const { location } = bar;
                const { ribbon, button: added } = addButton(
                    draft,
                    base,
                    { kind: "button", location, prefix: "cmdkit", label: `Neu & <${location}>`, isModern: false },
                    surroundings,
                );
                draft = moveButton(ribbon, draftBar(bar, base, ribbon), added, { beside, side: "after" }, surroundings);
                draft = setAction(
                    draft,
                    added,
                    0,
                    { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello", parameters: [...parameters] },
                    surroundings,
                );
                draft = setAction(draft, added, 1, { kind: "url", address: "https://example.com/?a=1&b=<ü>" }, surroundings);
                draft = setAction(
                    draft,
                    added,
                    2,
                    { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.canRun", parameters: [] },
                    surroundings,
                );
                draft = addCondition(draft, added, { type: "enable", id: "cmdkit.lab.R1.Enable" }, "cmdkit", surroundings);
                draft = addCondition(draft, added, { type: "enable", id: rule }, "cmdkit", surroundings);
                const append = { kind: "privilege", privilege: "Append", table, inverted: false } as const;
                const isBig = { kind: "value", column: "cmdkit_kind", value: "2", orUnknown: false, inverted: false } as const;
                const script = { library: "cmdkit_/lab.js", functionName: "cmdkit.canRun", parameters: [...parameters], orUnknown: false };
                const canRun = { kind: "javascript", ...script, inverted: false } as const;
                const not = <T extends SingleDemand>(each: T): T => ({ ...each, inverted: true });
                const more: Demand[] = [
                    append,
                    isBig,
                    canRun,
                    not(canRun),
                    { kind: "anyOf", of: [FORM_STATE_DEMANDS.saved, not(append)] },
                    { kind: "anyOf", of: [FORM_STATE_DEMANDS.new, not({ ...isBig, orUnknown: true }), canRun] },
                ];
                for (const each of [demand, ...more]) draft = makeCondition(draft, added, each, "cmdkit", surroundings)!.ribbon;
            }
            // Buttons the app has already lose and get conditions too.
            draft = addCondition(draft, buttonOf("F1"), { type: "enable", id: "Mscrm.CanWritePrimary" }, "cmdkit", surroundings);
            draft = removeCondition(draft, buttonOf("R1"), { type: "enable", id: "cmdkit.lab.R1.Enable" }, surroundings);
            await publish(() => draft);
            // The servers of Dataverse take the new state up one after the other, within about two seconds.
            for (const bar of [form, view])
                await expect
                    .poll(async () => asInApp(await loadBar(client, lab, bar.location)), { timeout: 10_000, interval: 1000 })
                    .toEqual(asInApp(draftBar(bar, base, draft)));
        }, 180_000);

        it("shows menus and their entries the way the preview of the draft did", async () => {
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const base = await loadOwnRibbon(client, table);
            const bars = await Promise.all([loadBar(client, lab, "form"), loadBar(client, lab, "view")]);
            const [form, view] = bars;
            const surroundings = await loadSurroundings(client, base);
            // Dataverse decides about the order of new buttons with the same numbers when it stores them.
            const numbered = (id: string, number: number) => mixedMenu(id).map((part) => part.replaceAll('"90"', `"${number}"`));
            let draft = withParts(base, ...numbered("cmdkit.lab.Mixed", 91), ...numbered("cmdkit.lab.Sorted", 92));
            const move = (bar: AppBar, id: string, place: Place) => {
                const { action } = ownButtons(draft).find((button) => button.id === id)!;
                draft = moveButton(draft, draftBar(bar, base, draft), { id, action }, place, surroundings);
            };
            const add = (bar: AppBar, kind: "button" | "menu", into: string | null) => {
                const { ribbon, button } = addButton(
                    draft,
                    base,
                    { kind, location: bar.location, prefix: "cmdkit", label: `Neu <${kind}>`, isModern: false },
                    surroundings,
                );
                draft = ribbon;
                if (into !== null) move(bar, button.id, { into });
                return button;
            };
            const listOf = ({ id }: { id: string }) => ownButtons(draft).find((button) => button.id === id)!.menu![0]!;

            move(form, "cmdkit.lab.Sorted.C", { beside: "cmdkit.lab.Sorted.F", side: "before" });
            for (const [bar, inBar] of [
                [form, "cmdkit.lab.R3.Button"],
                [view, "cmdkit.lab.V3.Button"],
            ] as const) {
                const list = listOf(add(bar, "menu", null));
                add(bar, "button", list);
                move(bar, inBar, { into: list });
                add(bar, "button", listOf(add(bar, "menu", list)));
            }
            // Out of a menu into the bar, and into a menu of Microsoft: in the middle and at its end.
            move(form, "cmdkit.lab.Sorted.A", { beside: "Mscrm.Form.cmdkit_lab.Save", side: "after" });
            const [microsofts] = everyControl(view).find(({ id }) => id === "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel")!.menu!;
            move(view, "cmdkit.lab.V1.Button", { beside: microsofts!.controls[1]!.id, side: "after" });
            add(view, "button", microsofts!.id);

            const entriesOf = (bar: AppBar, id: string) => entriesIn(everyControl(bar).find((control) => control.id === id)!).map((entry) => entry.id);
            expect(entriesOf(draftBar(form, base, draft), "cmdkit.lab.Mixed.Menu")).toEqual(mixedOrder("cmdkit.lab.Mixed"));
            await publish(() => draft);
            for (const bar of bars)
                await expect
                    .poll(async () => asInApp(await loadBar(client, lab, bar.location)), { timeout: 10_000, interval: 1000 })
                    .toEqual(asInApp(draftBar(bar, base, draft)));
        }, 180_000);

        /** Publishes a change, and expects the bars that the preview has shown. */
        async function arrives(change: (draft: OwnRibbon, bars: AppBar[]) => OwnRibbon, unseen: string[] = []): Promise<AppBar[]> {
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const places = ["form", "view", "subgrid"] as const;
            const originals = await Promise.all(places.map((location) => loadOriginals(client, lab, location)));
            const base = await loadOwnRibbon(client, table);
            const bars = await Promise.all(places.map((location) => loadBar(client, lab, location)));
            const draft = change(base, bars);
            await publish(() => draft, unseen);
            const previews = bars.map((bar, index) => draftBar(bar, base, draft, originals[index]));
            for (const preview of previews)
                await expect
                    .poll(async () => asInApp(await loadBar(client, lab, preview.location)), { timeout: 10_000, interval: 1000 })
                    .toEqual(asInApp(preview));
            return previews;
        }
        const idsIn = (bars: AppBar[]) => bars.flatMap((bar) => everyControl(bar).map(({ id }) => id));

        it("hides buttons and entries of Microsoft and shows them again the way the preview did", async () => {
            const EXPORT = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";
            const entries: string[] = [];
            const inView = (key: string) => `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
            const buttons = ["Mscrm.Form.cmdkit_lab.Close", "Mscrm.Form.cmdkit_lab.Deactivate", inView("OpenActiveStage"), inView("DeleteMenu")];
            const own = { id: "cmdkit.lab.V1.Button", action: "cmdkit.lab.V1.CustomAction" };
            const before = await arrives((draft, [, view]) => {
                entries.push(...entriesIn(everyControl(view!).find(({ id }) => id === EXPORT)!).flatMap(({ id }) => (id.startsWith("Mscrm.") ? [id] : [])));
                // The one behind the hidden ones has a smaller number than they. The own one must stay before it all the same.
                const placed = moveButton(draft, view!, own, { beside: inView("Deactivate"), side: "after" }, null);
                const hidden = [...buttons, entries[0]!].reduce((ribbon, id) => hide(ribbon, draft, id, "cmdkit", null), placed);
                return showAgain(hidden, "Mscrm.Form.cmdkit_lab.SaveAndClose");
            });
            const after = await arrives((draft) => [...buttons, entries[0]!].reduce(showAgain, draft));
            expect(idsIn(after)).toEqual(idsIn(before));
            expect(idsIn(after)).toEqual(expect.arrayContaining([...buttons, entries[0], "Mscrm.Form.cmdkit_lab.SaveAndClose"]));
        }, 240_000);

        /** Every attribute of the buttons of Microsoft in the app, but for the place and whose it is. */
        const attributes = async () => {
            const bars = await Promise.all((["form", "view"] as const).map(async (bar) => rawControls(await loadAppData(client, table, bar), bar)));
            const told = bars.flat().flatMap(({ control: { Menu, ...control } }) => {
                const id = ribbonId(control.Id);
                const [Command, PopulateQueryCommand] = [control.Command, control.PopulateQueryCommand].map((each) => ribbonId(each ?? ""));
                const menu = Menu && [ribbonId(Menu.Id ?? ""), Menu.MenuSection?.map(({ Id = "", Item }) => [ribbonId(Id), ribbonId(Item?.Id ?? "")])];
                const rest = { ...control, Id: id, Command, PopulateQueryCommand, Sequence: "", SolutionUniqueName: "", menu };
                return id.startsWith("cmdkit") ? [] : [[id, rest] as const];
            });
            return Object.fromEntries(told);
        };

        it("moves buttons and menus of Microsoft with everything they have, and brings the originals back", async () => {
            const inView = (key: string) => `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
            const [DEACTIVATE, EXCEL, ENTRY] = ["Mscrm.Form.cmdkit_lab.Deactivate", inView("ExportToExcel"), inView("StaticWorksheetAll")];
            const OWN = { id: "cmdkit.lab.V1.Button", action: "cmdkit.lab.V1.CustomAction" };
            const surroundings = await loadSurroundings(client, await loadOwnRibbon(client, table));
            const originals = await loadOriginals(client, { name: table, displayName: "Command Lab", traits: [] }, "view");
            const before = await attributes();
            let published!: OwnRibbon;
            const old: AppBar[] = [];
            const basis = (bar: AppBar) => ({
                barOf: (ribbon: OwnRibbon) => draftBar(bar, published, ribbon, bar.location === "view" ? originals : undefined),
                published,
                prefix: "cmdkit",
                surroundings,
                originals: bar.location === "view" ? originals : undefined,
            });
            const moved = await arrives(
                (draft, bars) => {
                    published = draft;
                    old.push(...bars);
                    const [form, view] = bars;
                    const move = (ribbon: OwnRibbon, bar: AppBar, button: { id: string; action: string | null }, beside: string) => {
                        const next = moveAny(ribbon, button, { beside, side: "before" }, basis(bar));
                        expect(next).not.toBe(ribbon);
                        return next;
                    };
                    const first = move(draft, form!, { id: DEACTIVATE, action: null }, "Mscrm.Form.cmdkit_lab.Save");
                    const second = move(first, view!, { id: EXCEL, action: null }, inView("NewRecord"));
                    // An own button into it, and one of its entries out of it.
                    const third = move(second, view!, OWN, ENTRY);
                    return move(third, view!, { id: ENTRY, action: ownButtons(third).find(({ id }) => id === ENTRY)!.action }, inView("NewRecord"));
                    // Its place is in a hidden menu, so the app does not name it as hidden.
                },
                [`cmdkit.${ENTRY}.Hide`],
            );
            const shownIn = (bar: AppBar) => bar.groups.flatMap(({ list }) => list.controls.flatMap(({ id, isHidden }) => (isHidden ? [] : [id])));
            expect(shownIn(moved[0]!).indexOf(DEACTIVATE)).toBe(shownIn(moved[0]!).indexOf("Mscrm.Form.cmdkit_lab.Save") - 1);
            expect(shownIn(moved[1]!)).toEqual(expect.arrayContaining([EXCEL, ENTRY]));
            const entries = entriesIn(everyControl(moved[1]!).find(({ id }) => id === EXCEL)!).map(({ id }) => id);
            expect(entries).toContain(OWN.id);
            expect(entries).not.toContain(ENTRY);
            expect(await attributes()).toEqual(before);
            // The menu goes back first, and the entry stays where it is, only once.
            const back = (id: string, unseen: string[] = []) =>
                arrives((draft, [, view]) => {
                    const base = { ...basis(view!), published: draft, barOf: (ribbon: OwnRibbon) => draftBar(view!, draft, ribbon, originals) };
                    return withoutOwnVersion(
                        draft,
                        ownButtons(draft).find((button) => button.id === id)!,
                        true,
                        base,
                    );
                }, unseen);
            // The own entries stay in there, only written elsewhere.
            const [excel] = everyControl(old[1]!).find(({ id }) => id === EXCEL)!.menu!;
            const others = ownButtons(published).flatMap(({ list, action }) => (list === excel!.id ? [action] : []));
            const [, half] = await back(EXCEL, [...others, OWN.action].sort());
            expect(everyControl(half!).filter(({ id }) => id === ENTRY)).toHaveLength(1);
            expect(shownIn(half!)).toContain(ENTRY);
            const [, whole] = await back(ENTRY);
            expect(shownIn(whole!)).not.toContain(ENTRY);
            expect(await attributes()).toEqual(before);
            await arrives(() => published);
            expect(await attributes()).toEqual(before);
        }, 240_000);

        it("lets own versions of all buttons of Microsoft do what the originals do, changes them, and brings the originals back", async () => {
            const DEACTIVATE = "Mscrm.Form.cmdkit_lab.Deactivate";
            const ADDED = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const places = ["form", "view", "subgrid"] as const;
            const surroundings = await loadSurroundings(client, await loadOwnRibbon(client, table));
            /** What a click on each button does, and the rules it goes by. */
            const commands = async () => {
                const told = places.map(async (place) => {
                    const data = await loadAppData(client, table, place);
                    return rawControls(data, place).flatMap(({ control: { Id, Command = "" } }) => {
                        const { DisplayRules = [], EnableRules = [], Actions = [] } = data.Ribbons?.[0]?.Commands?.[table]?.[ribbonId(Command)] ?? {};
                        const ribbon = data.Ribbons?.[0];
                        const isThere = (rule: string) => ribbon?.DisplayRules?.[table]?.[rule] ?? ribbon?.EnableRules?.[table]?.[rule];
                        const rules = [...DisplayRules, ...EnableRules].filter((rule) => isThere(rule) && !IN_EVERY_COMMAND.includes(rule));
                        const calls = Actions.map(({ Attributes: { FunctionName, Library }, Parameters }) => ({
                            FunctionName,
                            Library,
                            Parameters: Parameters.map(({ ParameterType, Value }) => [ParameterType, Value]),
                        }));
                        const id = ribbonId(Id);
                        return id.startsWith("cmdkit") ? [] : [[`${place} ${id}`, { rules: rules.sort(), calls }] as const];
                    });
                });
                return Object.fromEntries((await Promise.all(told)).flat());
            };
            const [before, did] = [await attributes(), await commands()];
            const original = await loadOwnRibbon(client, table);
            const old = await Promise.all(places.map((place) => loadBar(client, lab, place)));
            /** The buttons that have got an own command. */
            const changed: string[] = [];
            const changedIn = (draft: OwnRibbon, bar: AppBar): OwnRibbon => {
                const barOf = (ribbon: OwnRibbon) => draftBar(bar, original, ribbon);
                const basis = { barOf, published: original, prefix: "cmdkit", surroundings };
                const known = { known: bar.commands, prefix: "cmdkit", surroundings };
                const versions = [...movableIn(draft, bar).values()].reduce(
                    (ribbon, { id, action }) => (action === null ? (withOwnVersion(ribbon, id, basis) ?? ribbon) : ribbon),
                    draft,
                );
                const isTaken = takenOriginals(versions, surroundings);
                const taken = ownButtons(versions).filter((button) => isTaken(button) && sameBar(button.location, bar.location));
                return taken.reduce((ribbon, button) => {
                    const next = withCommandChanged(ribbon, button, known, (each) => addCondition(each, button, ADDED, "cmdkit", surroundings));
                    if (next !== ribbon) changed.push(`${bar.location} ${button.id}`);
                    return next;
                }, versions);
            };
            const label = { attribute: "LabelText", language: null } as const;
            await publish((draft) => {
                const versions = old.reduce(changedIn, draft);
                const button = ownButtons(versions).find(({ id }) => id === DEACTIVATE)!;
                return setText(versions, button, label, "Stilllegen", surroundings);
            });
            expect(changed).toEqual(expect.arrayContaining([`form ${DEACTIVATE}`, "view Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll"]));
            expect(changed.length).toBeGreaterThan(50);
            const wanted = Object.entries(did).map(([key, told]) => [key, changed.includes(key) ? { ...told, rules: [...told.rules, ADDED.id].sort() } : told]);
            await expect.poll(commands, { timeout: 10_000, interval: 1000 }).toEqual(Object.fromEntries(wanted));
            const now = await attributes();
            const changedOnly = { ...before, [DEACTIVATE]: { ...before[DEACTIVATE]!, LabelText: "Stilllegen", ToolTipTitle: "Stilllegen" } };
            const withoutCommands = (all: typeof now) => Object.fromEntries(Object.entries(all).map(([id, control]) => [id, { ...control, Command: "" }]));
            expect(withoutCommands(now)).toEqual(withoutCommands(changedOnly));
            await publish(() => original);
            await expect.poll(attributes, { timeout: 10_000, interval: 1000 }).toEqual(before);
            expect(await commands()).toEqual(did);
        }, 240_000);

        it("gives buttons and entries of Microsoft another icon and the old one back, and nothing else changes", async () => {
            const images = {
                "Mscrm.Form.cmdkit_lab.Close": "Add",
                // Its texts belong to an installed solution.
                "AccessChecker.OpenDialog.cmdkit_lab.Button": "$webresource:cmdkit_/star.svg",
                "Mscrm.HomepageGrid.cmdkit_lab.Edit": "$webresource:cmdkit_/star.svg",
                "Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll": "Delete",
            };
            const looks = (bars: AppBar[]) =>
                bars.flatMap((bar) => everyControl(asInApp(bar)).map(({ id, label, icon }) => ({ bar: bar.location, id, label, icon })));
            /** Attribute by attribute, also what the preview does not show, such as the tooltips. */
            const attributes = async () => {
                const bars = await Promise.all((["form", "view"] as const).map(async (bar) => rawControls(await loadAppData(client, table, bar), bar)));
                return bars.flat().flatMap(({ control }) => {
                    const id = ribbonId(control.Id);
                    const rest = { ...control, Id: id, Command: ribbonId(control.Command ?? ""), ModernImage: undefined, SolutionUniqueName: undefined };
                    return id in images ? [rest] : [];
                });
            };
            const oldAttributes = await attributes();
            let old: ReturnType<typeof looks> = [];
            const changed = await arrives((draft, bars) => {
                old = looks(bars);
                const controls = bars.flatMap(everyControl);
                return Object.entries(images).reduce(
                    (ribbon, [id, image]) =>
                        restyle(
                            ribbon,
                            draft,
                            controls.find((control) => control.id === id)!,
                            image,
                            "cmdkit",
                            null,
                        ),
                    draft,
                );
            });
            const wanted = new Map(Object.entries(images));
            // The entry has the same id in the subgrid. The one there keeps its icon.
            const iconIn = ({ id, bar, icon }: (typeof old)[number]) => (sameBar(locationOf(id), bar) ? iconOf(wanted.get(id)) : null) ?? icon;
            expect(looks(changed)).toEqual(old.map((each) => (wanted.has(each.id) ? { ...each, icon: iconIn(each) } : each)));
            expect(await attributes()).toEqual(oldAttributes);
            const back = await arrives((draft) => Object.keys(images).reduce(withoutRestyling, draft));
            expect(looks(back)).toEqual(old);
        }, 240_000);

        it("takes a new picture into the solution at once, never over another one", async () => {
            const solution = (await loadSolutions(client)).find(({ id }) => id === solutionId)!;
            const svg = (color: string) => new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><!-- „ü“ --><path fill="${color}" /></svg>`);
            const name = "cmdkit_/icons/Prufung_strasse_1-a.svg";
            await deletePicture(name);
            const upload = (color: string, file = "Prüfung (straße) 1-a.SVG") => uploadIcon(client, actions, solution, { name: file, content: svg(color) });
            expect(await upload("red")).toBe(name);
            expect(await loadIconNames(client)).toContain(name);
            const { [name]: picture } = await loadPictures(client, [name]);
            expect(Uint8Array.from(atob(picture!.split(",")[1]!), (character) => character.charCodeAt(0))).toEqual(svg("red"));
            const [row] = await getRows<{ webresourceid: string }>(
                client,
                collectionUrl("webresourceset", { select: ["webresourceid"], filter: `name eq '${name}'` }),
            );
            const filter = `_solutionid_value eq ${solutionId} and componenttype eq 61 and objectid eq ${row!.webresourceid}`;
            const inSolution = () => getRows(client, collectionUrl("solutioncomponents", { select: ["objectid"], filter }));
            expect(await inSolution()).toHaveLength(1);
            // The same file once more, as after a try that broke off.
            expect(await upload("red")).toBe(name);
            expect(await inSolution()).toHaveLength(1);
            // Dataverse does not tell names apart by their case.
            expect(await upload("red", "PRÜFUNG (straße) 1-a.svg")).toBe(name);
            await expect(upload("blue")).rejects.toMatchObject({ problem: "nameTaken", message: name });
            await deletePicture(name);
            // The tool relies on Dataverse to refuse these by itself.
            const create = (other: string) => actions.create("webresource", { name: other, displayname: "a", webresourcetype: 11, content: btoa("<svg />") });
            for (const other of ["CMDKIT_/Star.svg", "cmdkit_/a b.svg", "cmdkit_/a(1).svg", "cmdkit_//a.svg"]) await expect(create(other)).rejects.toThrow();
        }, 60_000);

        it("puts a table into a solution without its columns and forms, also when it is there already", async () => {
            await withEmptySolution(async (solution) => {
                expect(await loadTables(client, solution.id)).toEqual([]);
                const missing = await loadMissingTables(client, solution.id);
                expect(missing).toContainEqual({ name: table, displayName: "Command Lab", traits: [] });
                // Nobody can customize the first one, the second belongs to the system, and the third only connects others.
                const names = missing.map((each) => each.name);
                for (const other of ["appaction", "comment", "adx_invitation_invitecontacts"]) expect(names).not.toContain(other);
                for (let time = 0; time < 2; time++)
                    expect((await addTable(client, actions, solution, { name: table })).map((each) => each.name)).toEqual([table]);
                expect((await loadMissingTables(client, solution.id)).map((each) => each.name)).toEqual(names.filter((each) => each !== table));
                const filter = `_solutionid_value eq ${solution.id}`;
                const components = await getRows(client, collectionUrl("solutioncomponents", { select: ["componenttype", "rootcomponentbehavior"], filter }));
                expect(components).toMatchObject([{ componenttype: 1, rootcomponentbehavior: 2 }]);
            });
        }, 60_000);

        it("brings buttons to the very top of every app, puts them into the solution, and takes them away again", async () => {
            const top = { ...WHOLE_APP, displayName: "Whole app" };
            const before = await loadOwnRibbon(client, top.name);
            const barBefore = await loadBar(client, top, "top");
            const surroundings = await loadSurroundings(client, before);
            const add = (ribbon: OwnRibbon, kind: "button" | "menu", label: string) =>
                addButton(ribbon, before, { kind, location: "top", prefix: "cmdkit", label, isModern: false }, surroundings);
            const help = add(before, "button", "Hilfe & <mehr>");
            const more = add(help.ribbon, "menu", "Mehr");
            const entry = add(more.ribbon, "button", "Eintrag");
            const list = ownButtons(entry.ribbon).find(({ id }) => id === more.button.id)!.menu![0]!;
            let draft = moveButton(entry.ribbon, draftBar(barBefore, before, entry.ribbon), entry.button, { into: list }, surroundings);
            draft = setImage(draft, help.button, "$webresource:cmdkit_/star.svg");
            draft = makeCondition(draft, help.button, FORM_STATE_DEMANDS.saved, "cmdkit", surroundings)!.ribbon;
            draft = hide(draft, before, "Mscrm.TeamsChatCommandButton", "cmdkit", surroundings);
            await withEmptySolution(async (solution) => {
                const place = { table: top.name, solutionId: solution.id };
                await publish(() => draft, [], place);
                const inApp = asInApp(await loadBar(client, top, "top"));
                expect(inApp).toEqual(asInApp(draftBar(barBefore, before, draft)));
                expect(everyControl(inApp).map(({ label }) => label)).toEqual(expect.arrayContaining(["Hilfe & <mehr>", "Mehr", "Eintrag"]));
                const inSolution = collectionUrl("solutioncomponents", { select: ["componenttype"], filter: `_solutionid_value eq ${solution.id}` });
                expect(await getRows(client, inSolution)).toMatchObject([{ componenttype: 50 }]);
                await publish(() => before, [], place);
            });
            expect(asInApp(await loadBar(client, top, "top"))).toEqual(asInApp(barBefore));
        }, 280_000);

        const removeOwn = async (what: Added["what"]) => {
            for (const each of await loadAdded(client)) if (each.what === what) await removeAdded(actions, each);
            expect((await loadAdded(client)).map((each) => each.what)).not.toContain(what);
        };

        it("keeps every button when the solution goes that has brought them, and never offers it as one to work in", async () => {
            expect((await loadAdded(client)).map((each) => each.what)).toContain("transport");
            expect((await loadSolutions(client)).map((solution) => solution.name)).not.toContain("cmdkit_transport");
            const before = await loadOwnRibbon(client, table);
            await removeOwn("transport");
            expect(changesBetween(before, await loadOwnRibbon(client, table))).toEqual([]);
        }, 60_000);

        it("takes the page that opens the app, also when it has it already, and lets it go", async () => {
            const hasPage = async () => (await loadAppAccess(client, { name: table })).hasPage;
            await removeOwn("page");
            expect(await hasPage()).toBe(false);
            await installPage(actions);
            await installPage(actions);
            expect(await hasPage()).toBe(true);
        }, 240_000);

        it("brings modern commands into the app the way the preview of the draft did, and takes all changes or none", async () => {
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const start = await loadOwnRibbon(client, table);
            const surroundings = await loadSurroundings(client, start);
            const M1 = { id: "cmdkit_mod.M1!cmdkit_lab!0", action: "cmdkit_mod.M1!cmdkit_lab!0" };
            const R1 = "cmdkit.lab.R1.Button";
            let bar = await loadBar(client, lab, "form");
            let base = start;
            let draft = start;
            const add = (kind: "button" | "menu", label: string) => {
                const added = addButton(draft, base, { kind, location: "form", prefix: "cmdkit", label, isModern: true }, surroundings);
                draft = added.ribbon;
                return added.button.id;
            };
            const button = (id: string) => {
                const { action, menu } = ownButtons(draft).find((each) => each.id === id)!;
                return { id, action, list: menu?.[0] };
            };
            const move = (id: string, place: Place) => {
                draft = moveButton(draft, draftBar(bar, base, draft), button(id), place, surroundings);
            };
            const arrive = async () => {
                await publish(() => draft);
                const preview = asInApp(draftBar(bar, base, draft));
                expect(asInApp(await loadBar(client, lab, "form"))).toEqual(preview);
                base = await loadOwnRibbon(client, table);
                bar = await loadBar(client, lab, "form");
                draft = base;
            };

            const menuId = add("menu", "Neues <Menü>");
            const entry = add("button", "Neuer & „Eintrag“");
            move(entry, { into: button(menuId).list! });
            // Only one app gets the menu, and with it the entry. The group asks for something of its own.
            const apps = await getRows<{ appmoduleid: string; name: string }>(
                client,
                collectionUrl("appmodules", { select: ["appmoduleid", "name"], filter: "statecode eq 0" }),
            );
            const onlyIn = ({ appmoduleid: id, name }: (typeof apps)[number]) => {
                draft = setApp(draft, button(menuId), { id, name });
            };
            onlyIn(apps.at(-1)!);
            const group = button(menuId).list!;
            const isGroup = ({ attributes }: XmlElement) => attributes.Id === `${group}.Section`;
            const asking = mapParts(draft, ({ xml }) =>
                mapInside(xml, (each) => (isGroup(each) ? { ...each, attributes: { ...each.attributes, Command: group } } : each)),
            );
            const rule = '<EnableRules><EnableRule Id="cmdkit_mod.New!0!cmdkit_lab" /></EnableRules>';
            const command = parseXml(`<CommandDefinition Id="${group}" modern="true">${rule}<DisplayRules /><Actions /></CommandDefinition>`);
            draft = { ...asking, parts: [...asking.parts, { id: group, xml: command }] };
            const single = add("button", "Neu");
            move(single, { beside: R1, side: "after" });
            draft = setImage(draft, button(single), "$webresource:cmdkit_/star.svg");
            draft = setText(draft, button(single), { attribute: "ToolTipDescription", language: null }, "Sagt <hallo>", surroundings);
            const script = { library: "cmdkit_/lab.js", functionName: "cmdkit.canRun" };
            for (const id of [entry, single]) {
                draft = setAction(draft, button(id), 0, { kind: "javascript", ...script, parameters: [filledIn("PrimaryControl")] }, surroundings);
            }
            const demands: Demand[] = [
                FORM_STATE_DEMANDS.saved,
                { kind: "value", column: "cmdkit_kind", value: "2", orUnknown: false, inverted: false },
                { kind: "privilege", privilege: "Append", table, inverted: false },
                { kind: "javascript", ...script, parameters: [...EVERY_KIND], orUnknown: false, inverted: true },
            ];
            for (const demand of demands) draft = makeCondition(draft, button(single), demand, "cmdkit", surroundings)!.ribbon;
            draft = addCondition(draft, button(entry), { type: "enable", id: "cmdkit.lab.R1.Enable" }, "cmdkit", surroundings);
            await arrive();

            // The last one does not exist, so the first one must not stay.
            const [row] = await getRows<{ appactionid: string }>(
                client,
                collectionUrl("appactions", { select: ["appactionid"], filter: `uniquename eq '${M1.id}'` }),
            );
            const nowhere = { method: "DELETE" as const, url: "appactions(00000000-0000-4000-8000-000000000000)" };
            const rename = { method: "PATCH" as const, url: `appactions(${row!.appactionid})`, body: { buttonlabeltext: "Nie" } };
            // An environment with one language never gets this from the tool, so it is only sent here.
            const inEnglish = (text: string) => titlesRequest(row!.appactionid, "buttonlabeltext", [["1033", text]]);
            await expect(actions.transact!([rename, inEnglish("Nie"), nowhere])).rejects.toThrow();
            await expect(actions.transact!([inEnglish("")])).rejects.toThrow("base language");
            expect(modernChanges(base, await loadOwnRibbon(client, table))).toEqual([]);

            const readTitles = () => loadTitles(client, row!.appactionid, "buttonlabeltext");
            const before = (await readTitles()).get("1033")!;
            await actions.transact!([inEnglish("Ein „Text“")]);
            expect(await readTitles()).toEqual(new Map([["1033", "Ein „Text“"]]));
            expect(everyControl(await loadBar(client, lab, "form")).find(({ id }) => id === M1.id)!.label).toBe("Ein „Text“");
            // An empty column takes the text away in every language.
            const tooltip = (text: string | null) => ({ method: "PATCH" as const, url: rename.url, body: { buttontooltiptitle: text } });
            await actions.transact!([tooltip("Tipp"), tooltip(null)]);
            expect(await loadTitles(client, row!.appactionid, "buttontooltiptitle")).toEqual(new Map());
            await actions.transact!([inEnglish(before)]);
            expect(modernChanges(base, await loadOwnRibbon(client, table))).toEqual([]);

            move(entry, { beside: R1, side: "before" });
            move(single, { into: button(menuId).list! });
            // Dataverse only takes this for a new menu, so it is made anew with everything in it.
            onlyIn(apps[0]!);
            draft = setImage(setText(draft, M1, { attribute: "LabelText", language: null }, "Uno", surroundings), button(single), null);
            for (const { type, id } of ownChains(draft, null)
                .find((chain) => chain.button.id === single)!
                .conditions.slice(0, 2))
                draft = removeCondition(draft, button(single), { type, id }, surroundings);
            await arrive();

            draft = start;
            await arrive();
            expect(modernChanges(start, base)).toEqual([]);
        }, 180_000);

        it("brings the original of the history back to the letter", async () => {
            const [first] = await history.load(table);
            await publish(() => ribbonOf(first!));
            expect(changesBetween(original, await loadOwnRibbon(client, table))).toEqual([]);
            // Without a change everything is looked up, and the app must hold nothing own beyond that.
            expect(
                (await proveInApp(client, original, { mayShow: [original], oldBars: null, sharedParts: await loadSharedParts(client, table) })).missing,
            ).toEqual([]);
        }, 180_000);
    });
}
