/** Where a command bar sits. Dataverse uses two spellings: one in ribbon ids and one in the data of the app. */
export const BAR_LOCATIONS = ["form", "view", "subgrid"] as const;
export type BarLocation = (typeof BAR_LOCATIONS)[number];

/** The context the app asks for. A subgrid also has an "associated" twin for the related tab, drawn from the same ribbon. */
export const APP_CONTEXT: Record<BarLocation, string> = { form: "Form", view: "HomePageGrid", subgrid: "SubGridStandard" };

const BY_ID_PREFIX: Record<string, BarLocation> = { Form: "form", HomepageGrid: "view", SubGrid: "subgrid" };

/** Whether two places can be in the same bar. Null stands for a place that does not tell its bar. */
export const sameBar = (a: BarLocation | null, b: BarLocation | null) => a === null || b === null || a === b;

/** The menu "Process" of the form has ids that look like ones of the view. Whoever has the data of the bar can tell. */
const PROCESS_MENU = /^Mscrm\.HomepageGrid\.\w+\.MBPF\./;

/** The bar a ribbon id such as "Mscrm.Form.contact.MainTab.Save" belongs to, or null for other places, e.g. a tab of the old client. */
export function locationOf(ribbonId: string): BarLocation | null {
    if (PROCESS_MENU.test(ribbonId)) return null;
    const area = /^Mscrm\.(\w+)\./.exec(ribbonId)?.[1];
    return (area && BY_ID_PREFIX[area]) || null;
}
