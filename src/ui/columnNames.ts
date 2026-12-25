import type { Column } from "../core/columns";
import type { Messages } from "./i18n";

/** Lets every text call the columns of the open table and their values what the users call them. */
export function withColumnNames(m: Messages, columns: Column[]): Messages {
    const known = (name: string) => columns.find((each) => each.name === name);
    const column = (name: string) => m.checks.column(known(name)?.displayName ?? name);
    const value = (name: string, text: string) => m.checks.value(column(name), known(name)?.values?.find((each) => each.value === text)?.displayName ?? text);
    return { ...m, checks: { ...m.checks, column, value } };
}
