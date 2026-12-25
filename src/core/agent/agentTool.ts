/** What an AI can call. It gets plain data in English and never XML; nothing here can write to an environment. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { BAR_LOCATIONS, type BarLocation } from "../ribbon/location";
import { findTable, loadSolutions, loadTables, type Table } from "../solutions";
import { readRibbon } from "./readRibbon";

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

/** The way to a ribbon in steps: all solutions, the tables of one, the buttons of a table. */
async function read(client: DataverseClient, input: Input): Promise<unknown> {
    const tableName = textOf(input, "table");
    const solutionName = textOf(input, "solution");
    if (tableName) {
        const bar = barOf(input);
        const table = await findTable(client, tableName);
        if (!table) throw new Error(`There is no table "${tableName}". Call read with a solution to list its tables.`);
        return readRibbon(client, table, bar);
    }
    const solutions = await loadSolutions(client);
    if (!solutionName) return { solutions: solutions.map(named) };
    const solution = solutions.find(({ name }) => name === solutionName);
    if (!solution) throw new Error(`There is no unmanaged solution "${solutionName}". Call read without solution and table to list them.`);
    return { solution: solution.name, tables: (await loadTables(client, solution.id)).map(named) };
}

const ACTIONS: Record<string, (client: DataverseClient, input: Input) => Promise<unknown>> = { read };

/** The name of the wanted action, or null when there is no such thing. */
export function actionIn(input: unknown): string | null {
    const action = typeof input === "object" && input !== null && "action" in input ? input.action : null;
    return typeof action === "string" && Object.hasOwn(ACTIONS, action) ? action : null;
}

/** @param connect Rejects or throws when no environment is connected. */
export async function runAgentTool(input: unknown, connect: () => DataverseClient): Promise<AgentAnswer> {
    try {
        const action = ACTIONS[actionIn(input) ?? ""];
        if (!action) throw new Error(`The action must be "${Object.keys(ACTIONS).join('" or "')}".`);
        return { status: "success", result: await action(connect(), input as Input) };
    } catch (error) {
        return { status: "error", error: messageOf(error) };
    }
}
