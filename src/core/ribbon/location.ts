/** The command bars of a table. Dataverse uses two spellings: one in ribbon ids and one in the data of the app. */
export const BAR_LOCATIONS = ["form", "view", "subgrid"] as const;
/** "top" is the bar at the very top of every app, the only one of the ribbon without a table. */
export const EVERY_LOCATION = [...BAR_LOCATIONS, "top"] as const;
export type BarLocation = (typeof EVERY_LOCATION)[number];

/** The context the app asks for. A subgrid also has an "associated" twin for the related tab, drawn from the same ribbon. */
export const APP_CONTEXT: Record<BarLocation, string> = { form: "Form", view: "HomePageGrid", subgrid: "SubGridStandard", top: "Global" };

const BY_ID_PREFIX: Record<string, BarLocation> = { Form: "form", HomepageGrid: "view", SubGrid: "subgrid", GlobalTab: "top" };

/** Whether two places can be in the same bar. Null stands for a place that does not tell its bar. */
export const sameBar = (a: BarLocation | null, b: BarLocation | null) => a === null || b === null || a === b;

/** The menu "Process" of the form has ids that look like ones of the view. Whoever has the data of the bar can tell. */
const PROCESS_MENU = /^Mscrm\.HomepageGrid\.\w+\.MBPF\./;

/** The bar a ribbon id such as "Mscrm.Form.contact.MainTab.Save" belongs to, or null for other places, e.g. a tab of the old client. */
export function locationOf(ribbonId: string): BarLocation | null {
    if (PROCESS_MENU.test(ribbonId)) return null;
    const area = /^(?:Mscrm|Modern)\.(\w+)\./.exec(ribbonId)?.[1];
    return (area && BY_ID_PREFIX[area]) || null;
}

/**
 * Whether a ribbon can hide a button of a bar, or write another one in its place. The menu for Excel of the subgrid has entries with ids of
 * the view. What a ribbon does to such a place only happens in the view. Measured on a real environment.
 */
export const belongsTo = (ribbonId: string, bar: BarLocation | null) => sameBar(locationOf(ribbonId), bar);

/** The numbers of the tabs in the ribbon, by the part of the ids of their groups that names them. The data of the app has other ones. */
const MAIN_TAB = 100;
const TABS: Record<string, number> = { MainTab: MAIN_TAB, View: 1100, Chart: 1150, Developer: 1300 };
const MAIN_TAB_OF_VIEW = 1000;

/** The bars a modern command can name, by its number for them. The last one is the related tab, which the tool does not draw. */
export const ROW_CONTEXTS = ["Form", "HomePageGrid", "SubGridStandard", "SubGridAssociated"];

/**
 * Modern commands know no groups by name. They have one number for tab and group, as in 10010 for the group 10 of the tab 100. This is the
 * place such a number stands for. Read off the buttons of Microsoft that exist as a modern command as well.
 */
export const modernPlace = (context: number, group: number) => {
    const location = BAR_LOCATIONS.find((each) => APP_CONTEXT[each] === ROW_CONTEXTS[context]);
    return `Modern.${Object.keys(BY_ID_PREFIX).find((prefix) => BY_ID_PREFIX[prefix] === location) ?? "Related"}.${group}`;
};
/** The number a modern command has for its bar. */
export const contextOf = (location: BarLocation) => ROW_CONTEXTS.indexOf(APP_CONTEXT[location]);
const modernGroup = (location: BarLocation, number: number) => modernPlace(contextOf(location), number);
export const isModernGroup = (place: string) => place.startsWith("Modern.");
export const numberOfGroup = (place: string) => Number(place.slice(place.lastIndexOf(".") + 1));

/** The place of the group with the most common buttons, for a modern command. Every table has it, and it is the first one of its tab. */
export const firstModernGroup = (location: BarLocation) => modernGroup(location, (location === "view" ? MAIN_TAB_OF_VIEW : MAIN_TAB) * 100 + 10);

/** The place of a group of the ribbon for a modern command. Null for a group whose tab has no known number. */
export function modernGroupOf(group: string, sequence: number, location: BarLocation): string | null {
    const [root, , , tab = ""] = group.split(".");
    if (root !== "Mscrm") return null;
    const number = tab === "MainTab" && location === "view" ? MAIN_TAB_OF_VIEW : TABS[tab];
    return number === undefined || Number.isNaN(sequence) ? null : modernGroup(location, number * 100 + sequence);
}
