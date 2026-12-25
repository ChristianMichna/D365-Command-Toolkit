/** Checks a plan of an AI against the environment, with everything the window checks before it publishes, and shows what would come out. */
import { loadColumns } from "../columns";
import { messageOf } from "../errors";
import { loadLanguages } from "../languages";
import type { DataverseClient } from "../ports";
import { checkRibbon } from "../ribbon/check";
import { alternativesIn, demandIn, type SingleDemand } from "../ribbon/conditionEditing";
import { webResourceName } from "../ribbon/conditions";
import { draftBar } from "../ribbon/draftBar";
import type { BarLocation } from "../ribbon/location";
import { RULE_TYPES } from "../ribbon/ownChains";
import type { OwnRibbon, RibbonPart } from "../ribbon/ownRibbon";
import { referencesIn } from "../ribbon/references";
import { versionOf } from "../ribbon/ribbonChanges";
import { BUILT_IN, loadSurroundings } from "../ribbon/surroundings";
import { loadFunctions, loadScripts } from "../scripts";
import { findTable, type Solution, type Table } from "../solutions";
import { loadIconNames } from "../webResources";
import { applyPlan } from "./applyPlan";
import { changeFrom, listed, type PlannedChange } from "./planLanguage";
import { loadShown, reportOf, type RibbonReport } from "./readRibbon";

export interface Plan {
    solution: Solution;
    table: Table;
    location: BarLocation;
    /** The state of the ribbon it was made for. */
    version: string;
    changes: unknown[];
}

export type PlanReport =
    | {
          valid: true;
          /** The ids of the new buttons by the names the plan gives them. */
          newButtons: Record<string, string>;
          /** The ribbon and its bar as they would be. */
          after: RibbonReport;
      }
    /** `change` is the place in the list, counted from 0. */
    | { valid: false; problems: Array<{ change: number; problem: string }> };

/** Loads something when it is needed first, and only once. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
    let loading: Promise<T> | undefined;
    return () => (loading ??= load());
}

/** The conditions and functions a change names. */
const demandsIn = (change: PlannedChange): Array<[path: string, demand: SingleDemand]> => {
    if (change.do === "changeCondition") return alternativesIn(change.to).map((demand) => ["to", demand]);
    return change.do === "addCondition" && "kind" in change.condition ? alternativesIn(change.condition).map((demand) => ["condition", demand]) : [];
};

/** What a rule of a ribbon asks for, as far as a plan could write it. */
const demandsOfPart =
    (ribbon: OwnRibbon) =>
    ({ id, xml }: RibbonPart): SingleDemand[] => {
        const type = RULE_TYPES[xml.name];
        const demand = type && demandIn(ribbon, { type, id });
        return demand ? alternativesIn(demand) : [];
    };
const keyOf = (demand: SingleDemand) => JSON.stringify(Object.entries(demand).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Tells what a plan names that the environment does not have. The window offers only what is there; an AI can write anything. */
function createLookUp(client: DataverseClient, table: Table, published: OwnRibbon) {
    const columns = once(() => loadColumns(client, table.name));
    const icons = once(() => loadIconNames(client));
    const scripts = once(() => loadScripts(client));
    const languages = once(() => loadLanguages(client));
    const functions = new Map<string, Promise<string[]>>();
    const functionsOf = (script: string) => {
        const loading = functions.get(script) ?? loadFunctions(client, script);
        functions.set(script, loading);
        return loading;
    };
    // The app may know more than the tool finds. What is in use already is none of its business.
    const called = new Set(published.parts.flatMap(({ xml }) => referencesIn(xml)).flatMap(({ what, id }) => (what === "function" ? [id] : [])));
    const asked = new Set(published.parts.flatMap(demandsOfPart(published)).map(keyOf));

    async function checkFunction({ library, functionName }: { library: string; functionName: string }): Promise<void> {
        if (!(await scripts()).includes(library)) throw new Error(`there is no script "${library}".`);
        if (called.has(functionName) || BUILT_IN.includes(functionName)) return;
        const all = await functionsOf(library);
        if (!all.includes(functionName))
            throw new Error(`the app finds no function "${functionName}" in "${library}". It finds: ${listed(all, 100) || "none"}.`);
    }

    async function checkDemand(demand: SingleDemand): Promise<void> {
        if (asked.has(keyOf(demand))) return;
        if (demand.kind === "javascript") await checkFunction(demand);
        if (demand.kind === "privilege" && demand.table !== null && !(await findTable(client, demand.table)))
            throw new Error(`there is no table "${demand.table}".`);
        if (demand.kind !== "value") return;
        const all = await columns();
        const column = all.find(({ name }) => name === demand.column);
        if (!column) throw new Error(`a condition cannot ask for the column "${demand.column}". It can for: ${listed(all.map(({ name }) => name))}.`);
        // Nothing as the value asks for an empty column.
        if (!column.values || !demand.value || column.values.some(({ value }) => value === demand.value)) return;
        const values = column.values.map(({ value, displayName }) => `${value} (${displayName})`);
        throw new Error(`"${column.name}" has no value "${demand.value}". It has: ${listed(values)}.`);
    }

    async function check(change: PlannedChange): Promise<void> {
        const says = (path: string) => (error: unknown) => {
            throw new Error(`${path}: ${messageOf(error)}`);
        };
        for (const [path, demand] of demandsIn(change)) await checkDemand(demand).catch(says(path));
        if (change.do === "setAction" && change.action.kind === "javascript") await checkFunction(change.action).catch(says("action"));
        if (change.do === "setText" && change.language !== null) {
            const installed = await languages();
            if (!installed.includes(change.language))
                throw new Error(`The environment does not have the language "${change.language}", only ${listed(installed)}.`);
        }
        if (change.do === "setIcon" && change.icon?.startsWith("$webresource:")) {
            const name = webResourceName(change.icon);
            if (!(await icons()).includes(name)) throw new Error(`There is no picture "${name}". Only SVG web resources can be icons.`);
        }
    }
    return { check, languages };
}

export async function checkPlan(client: DataverseClient, { solution, table, location, version, changes }: Plan): Promise<PlanReport> {
    const shown = await loadShown(client, table, location);
    const { ribbon: published, bar, barProblem } = shown;
    if (versionOf(published) !== version)
        throw new Error("The ribbon of this table is not the one the plan builds on. Call read again and make the plan from there.");
    const lookUp = createLookUp(client, table, published);
    const [surroundings, planned] = await Promise.all([
        loadSurroundings(client, published),
        Promise.all(
            changes.map(async (each) => {
                try {
                    const change = changeFrom(each);
                    await lookUp.check(change);
                    return change;
                } catch (error) {
                    return messageOf(error);
                }
            }),
        ),
    ]);
    const namesLanguage = planned.some((change) => typeof change !== "string" && change.do === "setText" && change.language !== null);
    const languages = namesLanguage ? await lookUp.languages() : [];
    const { steps, newButtons } = applyPlan({ published, location, bar, barProblem, prefix: solution.prefix, surroundings, languages }, planned);
    const draft = steps.at(-1)?.ribbon ?? published;

    // The changes may have named something new.
    const around = await loadSurroundings(client, draft);
    const blocking = (ribbon: OwnRibbon) => checkRibbon(ribbon, around).flatMap((finding) => (finding.blocks ? [JSON.stringify(finding)] : []));
    const before = new Set(blocking(published));
    const broken = blocking(draft).filter((finding) => !before.has(finding));
    const found = steps.map(({ ribbon }) => new Set(broken.length ? blocking(ribbon) : []));
    const problems = [
        ...steps.flatMap(({ problem }, change) => (problem === null ? [] : [{ change, problem }])),
        ...broken.map((finding) => ({ change: found.findIndex((each) => each.has(finding)), problem: `This would break the ribbon: ${finding}` })),
    ].sort((a, b) => a.change - b.change);
    if (problems.length) return { valid: false, problems };
    return { valid: true, newButtons, after: reportOf({ ...shown, ribbon: draft, bar: bar && draftBar(bar, published, draft) }, around) };
}
