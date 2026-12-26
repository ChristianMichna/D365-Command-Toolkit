/** Checks a plan of an AI against the environment, with everything the window checks before it publishes, and shows what would come out. */
import { loadApps } from "../apps";
import { loadColumns } from "../columns";
import { ProblemError } from "../errors";
import { loadLanguages } from "../languages";
import type { DataverseClient } from "../ports";
import { checkRibbon } from "../ribbon/check";
import { alternativesIn, demandIn, type SingleDemand } from "../ribbon/conditionEditing";
import { webResourceName } from "../ribbon/conditions";
import type { BarLocation } from "../ribbon/location";
import { RULE_TYPES } from "../ribbon/ownChains";
import { changesBetween } from "../ribbon/ribbonChanges";
import type { OwnRibbon, RibbonPart } from "../ribbon/ownRibbon";
import { BUILT_IN, loadSurroundings, loadSurroundingsOfAll, type Surroundings } from "../ribbon/surroundings";
import { isWholeApp } from "../ribbon/wholeApp";
import { loadFunctions, loadScripts } from "../scripts";
import { findTable, type Solution, type Table } from "../solutions";
import { loadIconNames } from "../webResources";
import { withDescendants } from "../xml/xml";
import { applyPlan, type PlanBase, type PlanOutcome, type Unusable } from "./applyPlan";
import { changeFrom, isObject, listed, PlanError, type PlannedChange } from "./planLanguage";
import { loadState, reportOf, versionOfState, type AgentHost, type RibbonReport } from "./readRibbon";
import { withHidden } from "./shownBar";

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
    const apps = once(async () => (await loadApps(client, table)).apps);
    const functions = new Map<string, Promise<string[]>>();
    const functionsOf = (script: string) => {
        const loading = functions.get(script) ?? loadFunctions(client, script);
        functions.set(script, loading);
        return loading;
    };
    // The app may know more than the tool finds. What is in use already is none of its business.
    const callOf = (library = "", functionName = "") => `${webResourceName(library)}|${functionName}`;
    const elements = published.parts.flatMap(({ xml }) => withDescendants(xml));
    const called = new Set(elements.map(({ attributes }) => callOf(attributes.Library, attributes.FunctionName)));
    const asked = new Set(published.parts.flatMap(demandsOfPart(published)).map(keyOf));

    async function checkFunction({ library, functionName }: { library: string; functionName: string }): Promise<void> {
        if (!(await scripts()).includes(library)) throw new PlanError(`there is no script "${library}".`);
        if (called.has(callOf(library, functionName)) || BUILT_IN.includes(functionName)) return;
        const all = await functionsOf(library);
        if (!all.includes(functionName))
            throw new PlanError(`the app finds no function "${functionName}" in "${library}". It finds: ${listed(all, 100) || "none"}.`);
    }

    async function checkDemand(demand: SingleDemand): Promise<void> {
        if (asked.has(keyOf(demand))) return;
        if (demand.kind === "javascript") await checkFunction(demand);
        if (demand.kind === "privilege" && demand.table !== null && !(await findTable(client, demand.table)))
            throw new PlanError(`there is no table "${demand.table}".`);
        // The whole app has no columns. Whoever makes the plan come true says so.
        if (demand.kind !== "value" || isWholeApp(table.name)) return;
        const all = await columns();
        const column = all.find(({ name }) => name === demand.column);
        if (!column) throw new PlanError(`a condition cannot ask for the column "${demand.column}". It can for: ${listed(all.map(({ name }) => name))}.`);
        // Nothing as the value asks for an empty column.
        if (!column.values || !demand.value || column.values.some(({ value }) => value === demand.value)) return;
        const values = column.values.map(({ value, displayName }) => `${value} (${displayName})`);
        throw new PlanError(`"${column.name}" has no value "${demand.value}". It has: ${listed(values)}.`);
    }

    async function check(change: PlannedChange): Promise<void> {
        const says = (path: string) => (error: unknown) => {
            throw error instanceof PlanError ? new PlanError(`${path}: ${error.message}`) : error;
        };
        for (const [path, demand] of demandsIn(change)) await checkDemand(demand).catch(says(path));
        if (change.do === "addButton" && change.onlyInApp !== null) {
            const names = (await apps()).map(({ name }) => name);
            if (names.indexOf(change.onlyInApp) !== names.lastIndexOf(change.onlyInApp))
                throw new PlanError(`There is more than one app "${change.onlyInApp}". Only the user can choose one of them, in the window.`);
            if (!names.includes(change.onlyInApp)) throw new PlanError(`There is no app "${change.onlyInApp}" for this table, only ${listed(names)}.`);
        }
        if (change.do === "setAction" && change.action.kind === "javascript") await checkFunction(change.action).catch(says("action"));
        if (change.do === "setText" && change.language !== null) {
            const installed = await languages();
            if (!installed.includes(change.language))
                throw new PlanError(`The environment does not have the language "${change.language}", only ${listed(installed)}.`);
        }
        if (change.do === "setIcon" && change.icon?.startsWith("$webresource:")) {
            const name = webResourceName(change.icon);
            if (!(await icons()).includes(name)) throw new PlanError(`There is no picture "${name}". Only SVG web resources can be icons.`);
        }
    }
    return { check, languages, apps };
}

/** A plan with everything it takes to make its changes, or only some of them. */
export interface ReadyPlan {
    table: Table;
    base: PlanBase;
    changes: Array<PlannedChange | Unusable>;
    /** What is around the ribbon with all or some of the changes. */
    aroundOf: (ribbon: OwnRibbon) => Surroundings;
}

export async function preparePlan(host: AgentHost, { solution, table, location, version, changes }: Plan): Promise<ReadyPlan> {
    const { client } = host;
    const state = await loadState(host, table, location);
    const { ribbon: start, shown } = state;
    if (versionOfState(state) !== version)
        throw new ProblemError(
            "outdatedPlan",
            "The ribbon of this table, or the draft of the user, is not the one the plan builds on. Call read again and make the plan from there.",
        );
    if (state.draft && "problem" in state.draft) throw new Error(state.draft.problem);
    const lookUp = createLookUp(client, table, start);
    const [surroundings, withOriginals, planned] = await Promise.all([
        loadSurroundings(client, start),
        withHidden(client, table, shown),
        Promise.all(
            changes.map(async (each): Promise<PlannedChange | Unusable> => {
                try {
                    const change = changeFrom(each);
                    await lookUp.check(change);
                    return change;
                } catch (error) {
                    if (!(error instanceof PlanError)) throw error;
                    const adds = isObject(each) && each.do === "addButton" && typeof each.name === "string" ? each.name : null;
                    return { problem: error.message, adds };
                }
            }),
        ),
    ]);
    const namesLanguage = planned.some((change) => "do" in change && change.do === "setText" && change.language !== null);
    const languages = namesLanguage ? await lookUp.languages() : [];
    const namesApp = planned.some((change) => "do" in change && change.do === "addButton" && change.onlyInApp !== null);
    const apps = namesApp ? await lookUp.apps() : [];
    const base = { ...withOriginals, ribbon: start, prefix: solution.prefix, surroundings, languages, apps };
    // The changes may name something new, and without one of them something may stay that it would have taken away.
    const states = [start, ...applyPlan(base, planned).steps.map(({ ribbon }) => ribbon)];
    return { table, base, changes: planned, aroundOf: await loadSurroundingsOfAll(client, table.name, states) };
}

/** What comes out of a plan, or of some of its changes. */
export interface PlanResult extends Omit<PlanOutcome, "steps"> {
    ribbon: OwnRibbon;
    /** The ribbon after each of the changes. */
    steps: Array<{ change: number; ribbon: OwnRibbon }>;
    /** `change` is the place in the list of the plan, counted from 0. */
    problems: Array<{ change: number; problem: string }>;
}

/** @param wanted The places of the changes to make. */
export function carryOut({ base, changes, aroundOf }: ReadyPlan, wanted = [...changes.keys()]): PlanResult {
    const made = [...changes.entries()].filter(([place]) => wanted.includes(place));
    const { steps, ...outcome } = applyPlan(
        base,
        made.map(([, change]) => change),
    );
    const ribbon = steps.at(-1)?.ribbon ?? base.ribbon;
    const blocking = (of: OwnRibbon) => checkRibbon(of, aroundOf(of), base.published).flatMap((finding) => (finding.blocks ? [JSON.stringify(finding)] : []));
    const before = new Set(blocking(base.ribbon));
    const broken = blocking(ribbon).filter((finding) => !before.has(finding));
    const found = steps.map((step) => new Set(broken.length ? blocking(step.ribbon) : []));
    const problems = [
        ...steps.flatMap(({ problem }, step) => (problem === null ? [] : [{ step, problem }])),
        ...broken.map((finding) => ({ step: found.findIndex((each) => each.has(finding)), problem: `This would break the ribbon: ${finding}` })),
    ].sort((a, b) => a.step - b.step);
    const placeOf = (step: number) => made[step]?.[0] ?? step;
    return {
        ...outcome,
        ribbon,
        steps: steps.map((step, index) => ({ change: placeOf(index), ribbon: step.ribbon })),
        problems: problems.map(({ step, problem }) => ({ change: placeOf(step), problem })),
    };
}

/** The places of the changes that do something. A plan may also say what is so already. */
const placesWithEffect = ({ base }: ReadyPlan, { steps }: PlanResult) =>
    steps.flatMap(({ change, ribbon }, index) => (changesBetween(steps[index - 1]?.ribbon ?? base.ribbon, ribbon).length ? [change] : []));

/** What the user gets with the changes of a plan they want. All lists hold places of changes. */
export interface Choice {
    result: PlanResult;
    /** The changes to choose from: those with an effect beside all others. The rest never comes along. */
    offered: number[];
    /** Those that come along. */
    taken: number[];
    /** Those that do not work without an unwanted one. */
    blocked: number[];
    /** Those that change nothing without an unwanted one. */
    idle: number[];
}

/** What the user sees and what goes into their draft both come from here. */
export function choose(plan: ReadyPlan, unwanted: ReadonlySet<number>): Choice {
    const offered = placesWithEffect(plan, carryOut(plan));
    const wanted = offered.filter((place) => !unwanted.has(place));
    const blocked = new Set<number>();
    for (;;) {
        const working = wanted.filter((place) => !blocked.has(place));
        const result = carryOut(plan, working);
        if (!result.problems.length) {
            const taken = placesWithEffect(plan, result);
            return { result, offered, taken, blocked: [...blocked], idle: working.filter((place) => !taken.includes(place)) };
        }
        for (const { change } of result.problems) blocked.add(change);
    }
}

export async function checkPlan(host: AgentHost, plan: Plan): Promise<PlanReport> {
    const ready = await preparePlan(host, plan);
    const { ribbon, bar, barProblem, newButtons, problems } = carryOut(ready);
    if (problems.length) return { valid: false, problems };
    const { table, location } = plan;
    return { valid: true, newButtons, after: reportOf({ table, location, published: ready.base.published, ribbon, bar, barProblem }, ready.aroundOf(ribbon)) };
}
