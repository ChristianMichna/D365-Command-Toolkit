import type { AppBar, BarControl } from "../../src/core/ribbon/appBar";

const withoutRule = (control: BarControl): BarControl => ({
    ...control,
    conditions: control.conditions.filter(({ id }) => id !== "Mscrm.OutlookRenderTypeWeb"),
    children: control.children.map(withoutRule),
});

/** Dataverse adds a rule to nearly every command that holds in every browser. The preview of a new button does not have it yet. */
export const withoutAddedRule = (bar: AppBar): AppBar => ({
    ...bar,
    groups: bar.groups.map((group) => ({ ...group, controls: group.controls.map(withoutRule) })),
});
