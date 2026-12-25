/** What an AI can call. It gets plain data in English and never XML; nothing here can write to an environment. */
import { messageOf } from "../errors";
import { BAR_LOCATIONS, type BarLocation } from "../ribbon/location";
import { findTable, loadSolutions, loadTables, type Solution, type Table } from "../solutions";
import { checkPlan } from "./checkPlan";
import { flag, text } from "./planLanguage";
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
    const bar = BAR_LOCATIONS.find((each) => each === wanted);
    if (!bar) throw new Error(`bar must be one of ${BAR_LOCATIONS.join(", ")}.`);
    return bar;
}

/** The names an AI needs to go on. */
const named = ({ name, displayName }: Pick<Table, "name" | "displayName">) => ({ name, displayName });

function pick(solutions: Solution[], wanted: string): Solution {
    const solution = solutions.find(({ name }) => name === wanted);
    if (!solution) throw new Error(`There is no unmanaged solution "${wanted}". Call read without solution and table to list them.`);
    return solution;
}

/** The way to a ribbon in steps: all solutions, the tables of one, the buttons of a table. */
async function read(host: AgentHost, input: Input): Promise<unknown> {
    const { client } = host;
    const tableName = textOf(input, "table");
    const solutionName = textOf(input, "solution");
    if (tableName) {
        const bar = barOf(input);
        const table = await findTable(client, tableName);
        if (!table) throw new Error(`There is no table "${tableName}". Call read with a solution to list its tables.`);
        return readRibbon(host, table, bar, flag(input.published, "published"));
    }
    const solutions = await loadSolutions(client);
    if (!solutionName) return { solutions: solutions.map(named) };
    const solution = pick(solutions, solutionName);
    return { solution: solution.name, tables: (await loadTables(client, solution.id)).map(named) };
}

async function check(host: AgentHost, input: Input): Promise<unknown> {
    const { client } = host;
    const solutionName = text(input.solution, "solution");
    const tableName = text(input.table, "table");
    const version = text(input.version, "version");
    const { changes } = input;
    if (!Array.isArray(changes) || !changes.length) throw new Error("changes must be a list with at least one change.");
    const location = barOf(input);
    const solution = pick(await loadSolutions(client), solutionName);
    const table = (await loadTables(client, solution.id)).find(({ name }) => name === tableName);
    if (!table) throw new Error(`There is no table "${tableName}" in the solution "${solutionName}". Call read with the solution to list its tables.`);
    return checkPlan(host, { solution, table, location, version, changes });
}

const ACTIONS: Record<string, (host: AgentHost, input: Input) => Promise<unknown>> = { read, check };

/** The name of the wanted action, or null when there is no such thing. */
export function actionIn(input: unknown): string | null {
    const action = typeof input === "object" && input !== null && "action" in input ? input.action : null;
    return typeof action === "string" && Object.hasOwn(ACTIONS, action) ? action : null;
}

/** @param connect Rejects or throws when no environment is connected. */
export async function runAgentTool(input: unknown, connect: () => AgentHost): Promise<AgentAnswer> {
    try {
        const action = ACTIONS[actionIn(input) ?? ""];
        if (!action) throw new Error(`The action must be "${Object.keys(ACTIONS).join('" or "')}".`);
        return { status: "success", result: await action(connect(), input as Input) };
    } catch (error) {
        return { status: "error", error: messageOf(error) };
    }
}
