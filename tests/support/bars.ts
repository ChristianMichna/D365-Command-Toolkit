import type { AppBar } from "../../src/core/ribbon/appBar";

/** Dataverse adds a rule to every command that holds in every browser. The preview of a new button does not have it yet. */
export const withoutAddedRule = (bar: AppBar): AppBar => ({
    ...bar,
    groups: bar.groups.map((group) => ({
        ...group,
        controls: group.controls.map((control) => ({
            ...control,
            conditions: control.conditions.filter(({ id }) => id !== "Mscrm.OutlookRenderTypeWeb"),
        })),
    })),
});
