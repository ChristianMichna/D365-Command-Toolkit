import type { Column } from "../core/columns";
import type { Messages } from "./i18n";

/** Lets every text call the columns of the open table and their values what the users call them. */
export function withColumnNames(m: Messages, columns: Column[]): Messages {
    const value = (name: string, text: string) => {
        const column = columns.find((each) => each.name === name);
        return m.checks.value(column?.displayName ?? name, column?.values?.find((each) => each.value === text)?.displayName ?? text);
    };
    return { ...m, checks: { ...m.checks, value } };
}
