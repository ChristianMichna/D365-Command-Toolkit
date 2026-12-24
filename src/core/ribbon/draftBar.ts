/** The bar as the app will show it once a draft is published. */
import { conditionKey } from "./conditions";
import { everyControl, type AppBar, type BarControl } from "./appBar";
import { placeFor } from "./barOrder";
import { placedButtons } from "./editing";
import { sameBar } from "./location";
import { ownButtons, type OwnButton } from "./ownButtons";
import { ownCommands } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { changesBetween } from "./ribbonChanges";

/** @param base The published ribbon the draft was made from. */
export function draftBar(bar: AppBar, base: OwnRibbon, draft: OwnRibbon): AppBar {
    if (!changesBetween(base, draft).length) return bar;
    const buttonsOf = (ribbon: OwnRibbon) => new Map(ownButtons(ribbon).flatMap((each) => (sameBar(each.location, bar.location) ? [[each.id, each]] : [])));
    const [old, current] = [buttonsOf(base), buttonsOf(draft)];

    const changed = (control: BarControl): BarControl[] => {
        const [was, is] = [old.get(control.id), current.get(control.id)];
        if (was && !is) return [];
        // A button nobody has renamed keeps the text the app has for it.
        const label = is && was?.label !== is.label ? is.label : control.label;
        return [{ ...control, label, children: control.children.flatMap(changed) }];
    };
    const groups = bar.groups.map((group) => ({ ...group, controls: group.controls.flatMap(changed) }));
    const inApp = new Map(groups.flatMap(({ controls }) => controls).map((control) => [control.id, control]));

    const known = new Map(everyControl(bar).flatMap(({ conditions }) => conditions.map((condition) => [conditionKey(condition), condition])));
    const commands = ownCommands(draft, known);
    const newControl = ({ id, label, icon, command, sequence }: OwnButton): BarControl => ({
        id,
        label,
        icon,
        command,
        sequence,
        conditions: commands.get(command ?? "")?.conditions ?? [],
        children: [],
    });
    const listsIn = (ribbon: OwnRibbon) => new Map(placedButtons(ribbon).map(({ id, action, list }) => [`${action}|${id}`, list]));
    const [oldLists, placed] = [listsIn(base), placedButtons(draft)];
    /** What the app does not have of the published ribbon it will not have now either, unless the button goes elsewhere. */
    const controlOf = ({ id, action, list }: (typeof placed)[number]): BarControl | undefined => {
        const button = current.get(id);
        const isNew = button && button.command !== null && oldLists.get(`${action}|${id}`) !== list;
        return inApp.get(id) ?? (isNew ? newControl(button) : undefined);
    };
    const isPlaced = new Set(placed.map(({ id }) => id));
    return {
        ...bar,
        groups: groups.map((group) => {
            const controls = group.controls.filter(({ id }) => !isPlaced.has(id));
            for (const button of placed.filter(({ list }) => list === group.list)) {
                const control = controlOf(button);
                const others = controls.map(({ sequence }) => sequence);
                if (control) controls.splice(placeFor(button.sequence ?? Infinity, others), 0, { ...control, sequence: button.sequence });
            }
            return { ...group, controls };
        }),
    };
}
