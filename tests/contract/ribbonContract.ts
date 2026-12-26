/**
 * What every DataverseClient must answer, whether it is the in-memory fake or a live environment. The same suite runs
 * against both, so the fake cannot drift from Dataverse. It reads the lab table `cmdkit_lab`: three published buttons
 * R1 to R3 on the form, a hidden "Save & Close", and one button per kind of rule on the form (F…) and in the view (V…).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { checkPlan } from "../../src/core/agent/checkPlan";
import { readRibbon } from "../../src/core/agent/readRibbon";
import { entriesIn, everyControl, loadOriginals, type BarControl } from "../../src/core/ribbon/appBar";
import { loadColumns } from "../../src/core/columns";
import { loadLanguages, loadUserLanguage } from "../../src/core/languages";
import { proveInApp } from "../../src/core/ribbon/appProof";
import { checkRibbon } from "../../src/core/ribbon/check";
import type { Condition } from "../../src/core/ribbon/conditions";
import { BAR_LOCATIONS } from "../../src/core/ribbon/location";
import { loadBar, ownRules } from "../../src/core/ribbon/modernCommands";
import { TEXT_COLUMNS, ofRibbon } from "../../src/core/ribbon/modernParts";
import { loadTitles } from "../../src/core/ribbon/modernTexts";
import { loadMenus, missingInSolution, proveModernInApp } from "../../src/core/ribbon/modernProof";
import { loadOwnRibbon, loadRibbonsOfTables, loadSharedParts } from "../../src/core/ribbon/ownRibbon";
import { referenceKey } from "../../src/core/ribbon/references";
import { loadAppAccess } from "../../src/core/openApp";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownCommands } from "../../src/core/ribbon/ownChains";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { loadFunctions, loadScripts } from "../../src/core/scripts";
import { WHOLE_APP } from "../../src/core/ribbon/wholeApp";
import { findTable, loadSolutions, loadTables, type Table } from "../../src/core/solutions";
import { loadIconNames, loadPictures, PICTURES_AT_ONCE } from "../../src/core/webResources";
import { collectionUrl, getRows } from "../../src/core/webApi";
import { findRecords, loadRecord, valuesIn } from "../../src/core/records";
import { findUsers, loadRights } from "../../src/core/rights";
import { loadScreens, type Screen } from "../../src/core/screens";
import { parseXml } from "../../src/core/xml/xml";
import type { DataverseClient } from "../../src/core/ports";

export function describeRibbonContract(name: string, client: DataverseClient): void {
    describe(`Ribbon contract: ${name}`, () => {
        let lab: Table;

        beforeAll(async () => {
            const solution = (await loadSolutions(client)).find((s) => s.name === "cmdkit_lab");
            expect(solution?.prefix).toBe("cmdkit");
            const tables = await loadTables(client, solution!.id);
            expect(tables).toEqual([{ name: "cmdkit_lab", displayName: "Command Lab", traits: [] }]);
            lab = tables[0]!;
        });

        it("returns the table's own buttons with label, command and place", async () => {
            const buttons = ownButtons(await loadOwnRibbon(client, lab.name)).filter(({ modern }) => !modern);
            const save = { kind: "image", file: "Save" };
            const lists: Record<string, string> = {
                form: "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls",
                view: "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls",
            };
            const button = (key: string, label: string, location: string, sequence: number, icon: object = save) => ({
                id: `cmdkit.lab.${key}.Button`,
                action: `cmdkit.lab.${key}.CustomAction`,
                label,
                icon,
                command: `cmdkit.lab.${key}.Command`,
                location,
                sequence,
                list: lists[location],
                isInline: false,
                canBeEntry: true,
                menu: null,
            });
            expect(buttons.slice(0, 4)).toEqual([
                button("R1", "Eins & <Zwei>", "form", 50),
                button("R2", "Zwei", "form", 60),
                button("R3", "Drei", "form", 70, { kind: "webResource", name: "cmdkit_/star.svg" }),
                button("V1", "V1", "view", 101),
            ]);
            expect(buttons).toHaveLength(27);
        });

        /** Nobody has changed anything in the window. */
        const host = { client, loadDraft: () => Promise.resolve(null) };

        it("finds a table by its name and tells an AI about it", async () => {
            expect(await findTable(client, "cmdkit_nothing")).toBeNull();
            const table = await findTable(client, lab.name);
            expect(table).toEqual(lab);
            const [form, view] = await Promise.all([readRibbon(host, lab, "form"), readRibbon(host, lab, "view")]);
            expect(form.version).toBe(view.version);
            expect(form.ownButtons.map(({ id }) => id)).toEqual(expect.arrayContaining(["cmdkit.lab.R1.Button", "cmdkit.lab.R3.Button"]));
            expect(form.bar!.filter(({ isOwn }) => isOwn).length).toBeGreaterThan(3);
            expect(form).toMatchObject({ hidden: ["Mscrm.Form.cmdkit_lab.SaveAndClose"], problems: [] });
        });

        it("tells an AI what its plan would lead to, or what the environment does not have", async () => {
            const { version } = await readRibbon(host, lab, "form");
            const ask = (...changes: unknown[]) =>
                checkPlan(host, {
                    solution: { id: "", name: "cmdkit_lab", displayName: "", prefix: "cmdkit" },
                    table: lab,
                    location: "form",
                    version,
                    changes,
                });
            const hello = { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" };
            const added = (classic: boolean) => [
                { do: "addButton", name: "new", label: "New", classic, place: { after: "cmdkit.lab.R1.Button" } },
                { do: "setIcon", button: "new", icon: "$webresource:cmdkit_/star.svg" },
                { do: "setAction", button: "new", action: hello },
                { do: "addCondition", button: "new", condition: { kind: "value", column: "cmdkit_kind", value: "1" } },
                { do: "addCondition", button: "new", condition: { kind: "privilege", privilege: "Read", table: "cmdkit_lab" } },
            ];
            const reports = [
                await ask(...added(false), { do: "setText", button: "new", text: "label", value: "Neu" }),
                await ask(...added(true), { do: "setText", button: "new", text: "label", value: "Neu", language: "1033" }),
            ];
            for (const report of reports) {
                expect(report).toMatchObject({ valid: true, after: { problems: [] } });
                const labels = report.valid ? report.after.bar!.map(({ label }) => label) : [];
                expect(labels[labels.indexOf("Neu") - 1]).toBe("Eins & <Zwei>");
            }
            const problems = await ask(
                { do: "setAction", button: "cmdkit.lab.R1.Button", action: { ...hello, functionName: "cmdkit.nothing" } },
                { do: "setAction", button: "cmdkit.lab.R1.Button", action: { ...hello, library: "cmdkit_/nothing.js" } },
                { do: "setIcon", button: "cmdkit.lab.R1.Button", icon: "$webresource:cmdkit_/nothing.svg" },
            );
            expect(problems).toMatchObject({ valid: false, problems: [{ change: 0 }, { change: 1 }, { change: 2 }] });
        });

        it("tells an AI the same about the bar at the very top, which has no table", async () => {
            const { version, table } = await readRibbon(host, WHOLE_APP, "top");
            expect(table).toBeNull();
            const solution = { id: "", name: "cmdkit_lab", displayName: "", prefix: "cmdkit" };
            const ask = (condition: unknown) =>
                checkPlan(host, {
                    solution,
                    table: WHOLE_APP,
                    location: "top",
                    version,
                    changes: [
                        { do: "addButton", name: "new", label: "New" },
                        { do: "setIcon", button: "new", icon: "Phone" },
                        { do: "setAction", button: "new", action: { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" } },
                        { do: "addCondition", button: "new", condition },
                    ],
                });
            expect(await ask({ kind: "privilege", privilege: "Read", table: "cmdkit_lab" })).toMatchObject({ valid: true, after: { problems: [] } });
            const problem = expect.stringContaining("At the very top there are no selected rows") as string;
            expect(await ask({ kind: "value", column: "cmdkit_kind", value: "1" })).toMatchObject({ valid: false, problems: [{ change: 3, problem }] });
        });

        it("knows the languages of the environment, first the one it was made in", async () => {
            const languages = await loadLanguages(client);
            expect(languages[0]).toBe("1033");
            expect(new Set(languages).size).toBe(languages.length);
            expect(await loadUserLanguage(client)).toBe("1033");
        });

        it("knows the columns a condition can ask for, with the values a rule compares them to", async () => {
            const columns = await loadColumns(client, lab.name);
            const choice = (name: string, displayName: string, ...values: Array<[value: string, displayName: string]>) => ({
                name,
                displayName,
                values: values.map(([value, text]) => ({ value, displayName: text })),
            });
            expect(columns).toEqual([
                choice("cmdkit_kind", "Kind", ["1", "Small"], ["2", "Big"]),
                { name: "cmdkit_name", displayName: "Name", values: null },
                choice("cmdkit_ready", "Ready", ["1", "Yes"], ["0", "No"]),
                choice("statecode", "Status", ["0", "Active"], ["1", "Inactive"]),
                choice("statuscode", "Status Reason", ["1", "Active"], ["2", "Inactive"]),
            ]);
            // What stands for the whole app is no table.
            await expect(loadColumns(client, "null")).rejects.toThrow("HTTP 404");
        });

        it("knows the forms and views the users can open, with the columns on them", async () => {
            const { form, view } = await loadScreens(client, lab.name);
            const known = (screens: Screen[]) => screens.map(({ name, columns }) => [name, [...columns].sort()]).sort();
            expect(known(form)).toEqual([["Information", ["cmdkit_kind", "cmdkit_name", "cmdkit_ready", "ownerid"]]]);
            expect(known(view)).toEqual([
                ["Active Command Labs", ["cmdkit_name", "createdon"]],
                ["Inactive Command Labs", ["cmdkit_name", "createdon"]],
            ]);
        });

        it("finds records by a part of their name, and reads their values the way a rule writes them", async () => {
            const names = async (text: string) => (await findRecords(client, lab, text)).map(({ name }) => name);
            expect(await names("")).toEqual(expect.arrayContaining(["Vorschau 1", "Vorschau 2", "Vorschau 3"]));
            expect(await names(" vorschau 3 ")).toEqual(["Vorschau 3"]);
            expect(await names("it's & nobody")).toEqual([]);

            const columns = await loadColumns(client, lab.name);
            const valuesOf = async (name: string) => {
                const [record] = await findRecords(client, lab, name);
                const values = [...valuesIn(await loadRecord(client, lab, record!.id), columns)];
                return Object.fromEntries(values.map(([column, { value }]) => [column, value]));
            };
            expect(await valuesOf("Vorschau 1")).toEqual({ cmdkit_name: "Vorschau 1", cmdkit_kind: "2", cmdkit_ready: "1", statecode: "0", statuscode: "1" });
            expect(await valuesOf("Vorschau 3")).toEqual({ cmdkit_name: "Vorschau 3", cmdkit_kind: null, cmdkit_ready: null, statecode: "1", statuscode: "2" });
        });

        it("knows what a user may do in general and with one record", async () => {
            const [record] = await findRecords(client, lab, "Vorschau 1");
            const rightsOf = async (user: string | null) => {
                const asked = { tables: ["account", "nothing"], others: ["Flow", "Nothing"] };
                const { depths, onRecord } = await loadRights(client, { user, table: lab.name, record: record!.id, asked });
                return { depths: Object.fromEntries(depths), onRecord: [...onRecord].sort() };
            };
            const PRIVILEGES = ["Append", "AppendTo", "Assign", "Create", "Delete", "Read", "Share", "Write"];
            const all = (depth: string | null) =>
                Object.fromEntries(
                    [...["account", lab.name].flatMap((table) => PRIVILEGES.map((privilege) => `${table}|${privilege}`)), "Flow"].map((key) => [key, depth]),
                );
            expect(await rightsOf(null)).toEqual({ depths: all("Global"), onRecord: PRIVILEGES });

            const users = await findUsers(client, " dan ju");
            expect(users.map(({ name }) => name)).toEqual(["Dan Jump"]);
            expect(await rightsOf(users[0]!.id)).toEqual({ depths: all(null), onRecord: [] });
        });

        it("names the same icon in the own ribbon and in the data of the app", async () => {
            const own = ownButtons(await loadOwnRibbon(client, lab.name)).filter((button) => button.location === "form");
            const bar = new Map(everyControl(await loadBar(client, lab, "form")).map((control) => [control.id, control.icon]));
            expect(own.map((button) => bar.get(button.id))).toEqual(own.map((button) => button.icon));
            expect(new Set(own.map((button) => button.icon.kind))).toEqual(new Set(["image", "glyph", "webResource", "none"]));
        });

        it("knows from another table how the buttons look that this one hides", async () => {
            const SAVE_AND_CLOSE = "Mscrm.Form.cmdkit_lab.SaveAndClose";
            for (const location of BAR_LOCATIONS) {
                const [bar, originals] = await Promise.all([loadBar(client, lab, location), loadOriginals(client, lab, location)]);
                const lookOf = ({ label, icon, command }: BarControl) => ({ label, icon, command });
                const known = new Map(everyControl(originals).map((control) => [control.id, lookOf(control)]));
                const microsofts = everyControl(bar).filter(({ id }) => known.has(id));
                expect(microsofts.length).toBeGreaterThan(20);
                for (const control of microsofts) expect(known.get(control.id)).toEqual(lookOf(control));
                if (location !== "form") continue;
                expect(everyControl(bar).map(({ id }) => id)).not.toContain(SAVE_AND_CLOSE);
                expect(known.get(SAVE_AND_CLOSE)).toMatchObject({ label: "Save & Close", icon: { kind: "image", file: "SaveAndClose" } });
            }
        });

        it("returns the pictures of web resources and says which ones do not exist", async () => {
            const pictures = await loadPictures(client, ["cmdkit_/star.svg", "CMDKIT_/Star.svg", "cmdkit_/gone.svg"]);
            // The app finds a file whatever its case.
            expect(pictures["CMDKIT_/Star.svg"]).toBe(pictures["cmdkit_/star.svg"]);
            expect(pictures["cmdkit_/gone.svg"]).toBeNull();
            const [type, content = ""] = pictures["cmdkit_/star.svg"]!.split(",");
            expect(type).toBe("data:image/svg+xml;base64");
            expect(atob(content)).toMatch(/^<svg/);
        });

        it("names the pictures a button can use as its icon, without the hidden ones", async () => {
            const names = await loadIconNames(client);
            expect(names).toContain("cmdkit_/star.svg");
            const filter = "webresourcetype eq 11 and ishidden/Value eq true";
            const hidden = await getRows<{ name: string }>(client, collectionUrl("webresourceset", { select: ["name"], filter }));
            expect(hidden.length).toBeGreaterThan(0);
            for (const { name } of hidden) expect(names).not.toContain(name);
            const pictures = Object.values(await loadPictures(client, names.slice(0, PICTURES_AT_ONCE)));
            for (const picture of pictures) expect(picture).toMatch(/^data:image\/svg\+xml;/);
        });

        it("returns every part of the ribbon, also the ones that are no button", async () => {
            const { parts } = await loadOwnRibbon(client, lab.name);
            const count = (kind: string) => parts.filter((part) => part.xml.name === kind).length;
            const kinds = ["CustomAction", "CommandDefinition", "HideCustomAction", "LocLabel", "DisplayRule", "EnableRule"];
            expect(kinds.map(count)).toEqual([37, 39, 1, 3, 6, 23]);
            expect(parts).toHaveLength(109);
        });

        it.each(["form", "view"] as const)("means the same by a rule in the own ribbon and in the data of the app: %s", async (location) => {
            const own = ownCommands(await loadOwnRibbon(client, lab.name));
            const bar = await loadBar(client, lab, location);
            const published = bar.groups.flatMap(({ list }) => list.controls).filter((control) => control.id.startsWith("cmdkit.lab."));
            expect(published.length).toBeGreaterThan(8);
            for (const control of published) {
                // The app adds one rule of its own and brings the bodies of Microsoft's rules; the own ribbon only names them.
                const conditions = control.conditions.filter((condition) => condition.id.startsWith("cmdkit."));
                const inRibbon = own.get(control.command ?? "")?.conditions.filter((condition) => condition.id.startsWith("cmdkit."));
                expect(conditions).toEqual(inRibbon);
            }
        });

        it("knows everything the ribbon points to: Microsoft's rules and places, and web resources", async () => {
            const own = await loadOwnRibbon(client, lab.name);
            const surroundings = await loadSurroundings(client, own);
            expect(checkRibbon(own, surroundings, { ...own, parts: [] })).toEqual([]);
            const microsofts = [
                { what: "command", id: "Mscrm.SavePrimary" },
                { what: "command", id: "Mscrm.Form.cmdkit_lab.MainTab" },
                { what: "displayRule", id: "Mscrm.OutlookRenderTypeWeb" },
                { what: "template", id: "Mscrm.Templates.Flexible2" },
                { what: "label", id: "Entity.btnAddtoconfiguration.LabelText" },
            ] as const;
            expect(microsofts.filter((reference) => !surroundings.has(referenceKey(reference)))).toEqual([]);
            // Hiding any button of a bar passes the check.
            for (const location of BAR_LOCATIONS) {
                const places = everyControl(await loadBar(client, lab, location)).filter(({ id, modern }) => !id.startsWith("cmdkit.") && !modern);
                expect(places.filter(({ id }) => !surroundings.has(referenceKey({ what: "place", id })))).toEqual([]);
            }
            // Without them, the same ribbon points nowhere. So they are really there and not just not looked for.
            const missing = checkRibbon(own, new Set(), { ...own, parts: [] }).map(({ problem }) => (problem.kind === "missing" ? problem.what : problem.kind));
            expect(new Set(missing)).toEqual(new Set(["place", "enableRule", "webResource"]));
        });

        it.each(["form", "view", "subgrid"] as const)("knows every explained condition of the %s bar as a rule a button can take over", async (location) => {
            const surroundings = await loadSurroundings(client, { table: lab.name, parts: [] });
            const controls = everyControl(await loadBar(client, lab, location)).filter(({ modern }) => !modern);
            const conditions = controls.flatMap((control) => control.conditions);
            // Microsoft itself names a rule that nobody has defined.
            const isExplained = ({ checks }: Condition) => !checks.some(({ kind }) => kind === "unexplained");
            const microsofts = conditions.filter((condition) => !condition.id.startsWith("cmdkit.") && isExplained(condition));
            expect(microsofts.length).toBeGreaterThan(20);
            expect(microsofts.filter(({ type, id }) => !surroundings.has(referenceKey({ what: `${type}Rule`, id })))).toEqual([]);
        });

        it("names the scripts and their functions", async () => {
            expect(await loadScripts(client)).toEqual(expect.arrayContaining(["AppCommon/Telemetry/TelemetryLibrary.js", "cmdkit_/lab.js"]));
            expect(await loadFunctions(client, "cmdkit_/lab.js")).toEqual(["cmdkit.canRun", "cmdkit.hello"]);
        });

        it("tells which scripts a script depends on", async () => {
            // Microsoft's own pair: only the second script has the function.
            const command = `<CommandDefinition Id="c"><EnableRules /><DisplayRules /><Actions><JavaScriptFunction Library="$webresource:AppCommon/Telemetry/TelemetryLibrary.js" FunctionName="ClientUtility.ClientUtil.isUCI" /></Actions></CommandDefinition>`;
            const ribbon = { table: lab.name, parts: [{ id: "c", xml: parseXml(command) }] };
            expect(checkRibbon(ribbon, await loadSurroundings(client, ribbon), { ...ribbon, parts: [] })).toEqual([]);
        });

        it("shows every own part in the data of the app, so a published change can be proven there", async () => {
            const own = await loadOwnRibbon(client, lab.name);
            const mayShow = [{ table: lab.name, parts: [] }];
            const sharedParts = await loadSharedParts(client, lab.name);
            expect(await proveInApp(client, ofRibbon(own), { mayShow, oldBars: null, sharedParts })).toMatchObject({ missing: [], unseen: [] });
            expect(await proveModernInApp(client, own, mayShow)).toEqual({ missing: [], unseen: [], isRepeat: false });
        });

        it("finds the menus around a group of entries", async () => {
            const [group, menu, ...others] = await loadMenus(client, ["cmdkit_mod.G1!cmdkit_lab!0"]);
            expect(group).toEqual({
                id: "cmdkit_mod.G1!cmdkit_lab!0",
                columns: { isdisabled: false },
                links: { ParentAppActionId: "cmdkit_mod.D1!cmdkit_lab!0", AppModuleId: null },
            });
            expect(menu).toMatchObject({ id: "cmdkit_mod.D1!cmdkit_lab!0", links: { ParentAppActionId: null } });
            expect(others).toEqual([]);
            const [ofOneApp] = await loadMenus(client, ["cmdkit_mod.A1!cmdkit_lab!1"]);
            const app = ownButtons(await loadOwnRibbon(client, lab.name)).find(({ id }) => id === ofOneApp!.id)!.modern!.app;
            expect(app).not.toBeNull();
            expect(ofOneApp!.links.AppModuleId).toMatch(/^[0-9a-f-]{36}$/);
        });

        it("finds the own modern commands in the solution they belong to, and in no other", async () => {
            const after = await loadOwnRibbon(client, lab.name);
            const solutions = await loadSolutions(client);
            const missingIn = (name: string) =>
                missingInSolution(client, { before: { table: lab.name, parts: [] }, after }, solutions.find((solution) => solution.name === name)!.id);
            expect(await missingIn("cmdkit_lab")).toEqual([]);
            const other = solutions.find(({ name }) => name !== "cmdkit_lab")!.name;
            expect((await missingIn(other)).length).toBe(ownButtons(after).filter(({ modern }) => modern).length + 4);
        });

        it("knows which commands go by a rule, so that no own one counts as that of somebody else", async () => {
            const rules = await getRows<{ uniquename: string; appaction_appactionrule_classicrules: Array<{ uniquename: string }> }>(
                client,
                collectionUrl("appactionrules", {
                    select: ["uniquename"],
                    expand: ["appaction_appactionrule_classicrules($select=uniquename)"],
                    filter: ownRules(lab.name),
                }),
            );
            const users = rules.find(({ uniquename }) => uniquename === "cmdkit_mod.Big!1!cmdkit_lab")!.appaction_appactionrule_classicrules;
            expect(users.map(({ uniquename }) => uniquename)).toEqual(["cmdkit_mod.C1!cmdkit_lab!0"]);
            const surroundings = await loadSurroundings(client, { table: lab.name, parts: [] });
            expect([...surroundings].filter((key) => key.includes("cmdkit_mod."))).toEqual([]);
        });

        it("reads the texts of a modern command by language, also where there is none", async () => {
            const [row] = await getRows<{ appactionid: string; buttonlabeltext: string }>(
                client,
                collectionUrl("appactions", { select: ["appactionid", "buttonlabeltext"], filter: "uniquename eq 'cmdkit_mod.M1!cmdkit_lab!0'" }),
            );
            expect((await loadTitles(client, row!.appactionid, "buttonlabeltext")).get("1033")).toBe(row!.buttonlabeltext);
            for (const column of Object.values(TEXT_COLUMNS).filter((each) => each !== "buttonlabeltext"))
                expect(await loadTitles(client, row!.appactionid, column)).toEqual(new Map());
        });

        it("knows the names the modern commands and rules of installed solutions have taken", async () => {
            const surroundings = await loadSurroundings(client, { table: "account", parts: [] });
            const taken = [
                { what: "place", id: "msdyn_Mscrm.HomepageGrid.account.MergeRecords!account!1" },
                { what: "displayRule", id: "msdyn_Mscrm.CanWriteAccount!1!account" },
            ] as const;
            expect(taken.filter((reference) => !surroundings.has(referenceKey(reference)))).toEqual([]);
        });

        it("leaves out what installed solutions bring", async () => {
            const installed = await getRows(client, collectionUrl("ribbondiffs", { select: ["diffid"], filter: "ismanaged eq true and entity eq 'account'" }));
            expect(installed.length).toBeGreaterThan(0);
            expect((await loadOwnRibbon(client, "account")).parts).toEqual([]);
        });

        it("reads the own ribbons of all tables at once, as each of them is", async () => {
            const ribbons = await loadRibbonsOfTables(client);
            expect(ribbons.map(({ table }) => table)).toEqual(expect.arrayContaining(["cmdkit_lab"]));
            const lab = ribbons.find(({ table }) => table === "cmdkit_lab")!;
            expect(changesBetween(ofRibbon(await loadOwnRibbon(client, "cmdkit_lab")), lab)).toEqual([]);
        });

        it("returns the form's bar in the order of the app, with own and standard buttons and without the hidden one", async () => {
            const bar = await loadBar(client, lab, "form");
            const save = bar.groups[0]!;
            const labels = save.list.controls.map((control) => control.label);
            expect(save.label).toBe("Save");
            expect(labels.slice(0, 2)).toEqual(["Save", "Mark Complete"]);
            expect(labels.filter((label) => ["Eins & <Zwei>", "Zwei", "Drei", "Delete"].includes(label))).toEqual(["Eins & <Zwei>", "Zwei", "Delete", "Drei"]);
            expect(labels).not.toContain("Save & Close");
        });

        it("returns the modern commands of a bar with their app, their rules and the entries of their menus", async () => {
            const modernIn = async (location: "form" | "view") =>
                everyControl(await loadBar(client, lab, location)).filter(({ id, modern }) => modern && id.startsWith("cmdkit_mod."));
            const form = await modernIn("form");
            // Microsoft brings one for every table.
            expect(everyControl(await loadBar(client, lab, "form")).map(({ id }) => id)).toContain("msdyn_msdyn_Mscrm.Form.Copilot.Summarize!0");
            const keysOf = (controls: BarControl[]) => controls.map(({ id }) => /\.(\w+)!/.exec(id)![1]).sort();
            expect(keysOf(form)).toEqual(["C1", "C2", "C4", "D1", "K1", "K2", "M1", "M2", "S1", "X1", "X2"]);
            const find = (key: string) => form.find(({ id }) => id.startsWith(`cmdkit_mod.${key}!`))!;
            expect(find("D1").menu!.map(({ controls }) => keysOf(controls))).toEqual([["K1", "K2"]]);
            expect(find("C4").icon).toEqual({ kind: "webResource", name: "cmdkit_/star.svg" });
            const checksOf = (key: string) => find(key).conditions.map(({ type, checks }) => ({ type, checks }));
            expect(checksOf("C1")).toMatchObject([{ type: "display", checks: [{ kind: "value", column: "cmdkit_kind" }] }]);
            expect(checksOf("C2")).toMatchObject([{ type: "enable", checks: [{ kind: "formState", state: "Create" }] }]);
            expect(checksOf("C4")).toMatchObject([{ type: "enable", checks: [{ kind: "javascript", library: "cmdkit_/lab.js" }] }]);
            expect(await modernIn("view")).toMatchObject([{ label: "Modern A1", modern: { app: "Power Platform Environment Settings" } }]);
        });

        it.each(["form", "view", "subgrid"] as const)("returns a %s bar whose texts are all readable", async (location) => {
            const bar = await loadBar(client, lab, location);
            const controls = everyControl(bar);
            expect(controls.length).toBeGreaterThan(5);
            expect(controls.filter((control) => /\$|\{0\}/.test(control.label))).toEqual([]);
            expect(controls.filter((control) => control.id.includes("|"))).toEqual([]);
        });

        it("names the apps that hold a table", async () => {
            const { apps, isTableInApp } = await loadAppAccess(client, { name: "contact" });
            expect(isTableInApp).toBe(true);
            expect(apps.length).toBeGreaterThan(1);
            for (const app of apps) expect(app).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/) as string, name: expect.stringMatching(/./) as string });
            const others = await loadAppAccess(client, { name: "cmdkit_no_such_table" });
            expect(others.isTableInApp).toBe(false);
            expect(others.apps).toEqual(expect.arrayContaining(apps));
        });

        it("returns the menu of a flyout with its entries", async () => {
            const bar = await loadBar(client, lab, "form");
            const process = everyControl(bar).find((control) => control.label === "Process");
            expect(process && entriesIn(process).map((entry) => entry.label)).toContain("Switch Process");
        });
    });
}
