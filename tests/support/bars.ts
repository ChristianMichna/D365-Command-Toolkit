import type { AppBar, BarControl, BarList } from "../../src/core/ribbon/appBar";

function mapped(bar: AppBar, change: (control: BarControl) => BarControl | []): AppBar {
    const inList = ({ controls, ...list }: BarList): BarList => ({
        ...list,
        controls: controls.map((control) => ({ ...control, menu: control.menu?.map(inList) ?? null })).flatMap(change),
    });
    return { ...bar, groups: bar.groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

/** What the app has of the preview of a draft. That one keeps hidden buttons, for the user to show them again. */
export const withoutHidden = (bar: AppBar): AppBar => mapped(bar, (control) => (control.isHidden ? [] : control));

/** Dataverse adds these rules to nearly every command. They hold in every browser. */
const ADDED_RULES = ["Mscrm.OutlookRenderTypeWeb", "Mscrm.GlobalTab"];

/**
 * What can be compared of the preview and the app. The preview of a new button does not have those rules yet. How Microsoft writes a button,
 * what its commands say and what references to texts mean, only the app knows. The rules of a modern command come in any order.
 */
export const asInApp = (bar: AppBar): AppBar =>
    mapped({ ...withoutHidden(bar), texts: {}, commands: {} }, (control) => ({
        ...control,
        written: undefined,
        conditions: control.conditions.filter(({ id }) => !ADDED_RULES.includes(id)).sort((a, b) => (control.modern ? a.id.localeCompare(b.id) : 0)),
    }));
