/** What an AI can call. It gets plain data in English and never XML; nothing here can write to an environment. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { EVERY_LOCATION, type BarLocation } from "../ribbon/location";
import { barsOf, isWholeApp, WHOLE_APP } from "../ribbon/wholeApp";
import { findTable, loadSolutions, loadTables, type Solution, type Table } from "../solutions";
import { checkPlan, type Plan, type PlanReport } from "./checkPlan";
import { flag, text } from "./planLanguage";
import type { createProposals, Outcome } from "./proposals";
import { readRibbon, type AgentHost } from "./readRibbon";

export type AgentAnswer = { status: "success"; result: unknown } | { status: "error"; error: string };

type Input = Record<string, unknown>;

/** A text of the input, or null when it is missing. */
function textOf(input: Input, name: string): string | null {
    const value = input[name] ?? null;
    if (value !== null && typeof value !== "string") throw new Error(`${name} must be a text.`);
    return value || null;
}

function barOf(input: Input): BarLocation {
    const wanted = textOf(input, "bar") ?? "form";
    const bar = EVERY_LOCATION.find((each) => each === wanted);
    if (!bar) throw new Error(`bar must be one of ${EVERY_LOCATION.join(", ")}.`);
    return bar;
}

/** The whole app has only the bar at the very top, and no table has that one. */
function checkBar(tableName: string, bar: BarLocation) {
    if (!barsOf(tableName).includes(bar))
        throw new Error(`There is no table "${tableName}". For the bar at the very top set bar to "top" and leave table out.`);
}

/** The table a bar belongs to. The one at the very top has none, so nobody has to name what stands for it. */
function tableNameOf(input: Input): string | null {
    const name = textOf(input, "table");
    const bar = barOf(input);
    if (bar !== "top") {
        if (name) checkBar(name, bar);
        return name;
    }
    if (name) throw new Error("The bar at the very top belongs to no table. Leave table out.");
    return WHOLE_APP.name;
}

/** The names an AI needs to go on. */
const named = ({ name, displayName }: Pick<Table, "name" | "displayName">) => ({ name, displayName });

function pick(solutions: Solution[], wanted: string): Solution {
    const solution = solutions.find(({ name }) => name === wanted);
    if (!solution) throw new Error(`There is no unmanaged solution "${wanted}". Call read without solution and table to list them.`);
    return solution;
}

/** With the plans it has left for the user. */
export interface ToolHost extends AgentHost {
    proposals: () => Promise<ReturnType<typeof createProposals>>;
}

/** What became of the last plan the AI has left. An open one is outdated as soon as the ribbon or the draft is another one. */
type ProposalReport = { proposedAt: string; summary: string } & (Outcome | { status: "open" | "outdated" });

async function proposalFor({ proposals }: ToolHost, table: string, version: string): Promise<ProposalReport | { problem: string } | null> {
    try {
        const last = (await (await proposals()).all()).find((each) => each.table === table);
        if (!last) return null;
        const { proposedAt, summary, outcome } = last;
        return { proposedAt, summary, ...(outcome ?? { status: last.version === version ? "open" : "outdated" }) };
    } catch (error) {
        // The buttons are worth more than this, so they come anyway.
        return { problem: `It is not known what became of the last one (${messageOf(error)}).` };
    }
}

/** The way to a ribbon in steps: all solutions, the tables of one, the buttons of a table. */
async function read(host: ToolHost, input: Input): Promise<unknown> {
    const { client } = host;
    const tableName = tableNameOf(input);
    const solutionName = textOf(input, "solution");
    if (tableName) {
        const bar = barOf(input);
        const table = isWholeApp(tableName) ? WHOLE_APP : await findTable(client, tableName);
        if (!table) throw new Error(`There is no table "${tableName}". Call read with a solution to list its tables.`);
        const report = await readRibbon(host, table, bar, flag(input.published, "published"));
        const proposal = await proposalFor(host, table.name, report.version);
        return { ...report, ...(proposal && { proposal }) };
    }
    const solutions = await loadSolutions(client);
    if (!solutionName) return { solutions: solutions.map(named) };
    const solution = pick(solutions, solutionName);
    return { solution: solution.name, tables: (await loadTables(client, solution.id)).map(named) };
}

type Target = Pick<Plan, "solution" | "table" | "location">;

/** The solution, the table and the bar a plan is for. */
export async function findTarget(client: DataverseClient, solutionName: string, tableName: string, location: BarLocation): Promise<Target> {
    checkBar(tableName, location);
    const solution = pick(await loadSolutions(client), solutionName);
    if (isWholeApp(tableName)) return { solution, table: WHOLE_APP, location };
    const table = (await loadTables(client, solution.id)).find(({ name }) => name === tableName);
    if (!table) throw new Error(`There is no table "${tableName}" in the solution "${solutionName}". Call read with the solution to list its tables.`);
    return { solution, table, location };
}

async function planIn({ client }: AgentHost, input: Input): Promise<Plan> {
    const solutionName = text(input.solution, "solution");
    const tableName = tableNameOf(input) ?? text(input.table, "table");
    const version = text(input.version, "version");
    const { changes } = input;
    if (!Array.isArray(changes) || !changes.length) throw new Error("changes must be a list with at least one change.");
    return { ...(await findTarget(client, solutionName, tableName, barOf(input))), version, changes };
}

const check = async (host: AgentHost, input: Input): Promise<PlanReport> => checkPlan(host, await planIn(host, input));

/** Leaves a plan without mistakes for the user. Nothing changes until they accept it in the window, not even their draft. */
async function propose(host: ToolHost, input: Input): Promise<PlanReport & { proposal?: ProposalReport }> {
    const summary = text(input.summary, "summary");
    const plan = await planIn(host, input);
    const report = await checkPlan(host, plan);
    if (!report.valid) return report;
    const { solution, table, location, version, changes } = plan;
    const proposedAt = new Date().toISOString();
    const left = { solution: solution.name, table: table.name, location, version, summary, changes, proposedAt, outcome: null };
    await (await host.proposals()).add(left);
    return { ...report, proposal: { proposedAt, summary, status: "open" } };
}

const ACTIONS: Record<string, (host: ToolHost, input: Input) => Promise<unknown>> = { read, check, propose };

/** The name of the wanted action, or null when there is no such thing. */
export function actionIn(input: unknown): string | null {
    const action = typeof input === "object" && input !== null && "action" in input ? input.action : null;
    return typeof action === "string" && Object.hasOwn(ACTIONS, action) ? action : null;
}

/** @param connect Rejects or throws when no environment is connected. */
export async function runAgentTool(input: unknown, connect: () => ToolHost): Promise<AgentAnswer> {
    try {
        const action = ACTIONS[actionIn(input) ?? ""];
        if (!action) throw new Error(`The action must be one of ${Object.keys(ACTIONS).join(", ")}.`);
        return { status: "success", result: await action(connect(), input as Input) };
    } catch (error) {
        return { status: "error", error: messageOf(error) };
    }
}
