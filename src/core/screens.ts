/** The forms and views of a table. In the app, a rule only gets the value of a column that is on the open one. */
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface Screen {
    name: string;
    /** The logical names of the columns on it. */
    columns: ReadonlySet<string>;
}
export type Screens = Record<"form" | "view", Screen[]>;

/** The app knows the status of a record everywhere. */
export const ALWAYS_KNOWN = "statecode";

const MAIN_FORM = 2;
const PUBLIC_VIEW = 0;

const namesIn = (xml: string | null, pattern: RegExp) => new Set([...(xml ?? "").matchAll(pattern)].flatMap(([, name]) => name ?? []));

/** Those the users can open. */
export async function loadScreens(client: DataverseClient, table: string): Promise<Screens> {
    const [forms, views] = await Promise.all([
        getRows<{ name: string; formxml: string | null }>(
            client,
            collectionUrl("systemforms", {
                select: ["name", "formxml"],
                filter: `objecttypecode eq ${textLiteral(table)} and type eq ${MAIN_FORM} and formactivationstate eq 1`,
            }),
        ),
        getRows<{ name: string; layoutxml: string | null }>(
            client,
            collectionUrl("savedqueries", {
                select: ["name", "layoutxml"],
                filter: `returnedtypecode eq ${textLiteral(table)} and querytype eq ${PUBLIC_VIEW} and statecode eq 0`,
            }),
        ),
    ]);
    return {
        form: forms.map(({ name, formxml }) => ({ name, columns: namesIn(formxml, /\bdatafieldname="([^"]+)"/g) })),
        view: views.map(({ name, layoutxml }) => ({ name, columns: namesIn(layoutxml, /<cell\b[^>]*?\bname="([^"]+)"/g) })),
    };
}

/** Where the app does not know the value of a column. */
export const screensWithout = (column: string, screens: Screen[]): Screen[] =>
    column === ALWAYS_KNOWN ? [] : screens.filter(({ columns }) => !columns.has(column));

/** Whether no screen has it. Without any screen nobody can tell. */
export const isNowhere = (column: string, screens: Screen[]): boolean => screens.length > 0 && screensWithout(column, screens).length === screens.length;
