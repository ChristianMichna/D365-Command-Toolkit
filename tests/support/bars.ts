import type { AppBar, BarControl, BarList } from "../../src/core/ribbon/appBar";

const inList = ({ id, controls }: BarList): BarList => ({ id, controls: controls.map(withoutRule) });
const withoutRule = (control: BarControl): BarControl => ({
    ...control,
    conditions: control.conditions.filter(({ id }) => id !== "Mscrm.OutlookRenderTypeWeb"),
    menu: control.menu?.map(inList) ?? null,
});

/** Dataverse adds a rule to nearly every command that holds in every browser. The preview of a new button does not have it yet. */
export const withoutAddedRule = (bar: AppBar): AppBar => ({
    ...bar,
    groups: bar.groups.map((group) => ({ ...group, list: inList(group.list) })),
});
