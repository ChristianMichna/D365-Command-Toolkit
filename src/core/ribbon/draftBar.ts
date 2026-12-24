/** The bar as the app will show it once a draft is published. */
import { conditionKey, isOldClientRule, type Condition } from "./conditions";
import { everyControl, type AppBar, type BarControl } from "./appBar";
import { placeFor } from "./barOrder";
import { placedButtons, textsOf } from "./editing";
import { sameBar } from "./location";
import { ownButtons, type OwnButton } from "./ownButtons";
import { ownCommands } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { changesBetween } from "./ribbonChanges";

/** The order the app has them in. */
const CONDITION_TYPES = ["display", "enable"] as const;

/** @param base The published ribbon the draft was made from. */
export function draftBar(bar: AppBar, base: OwnRibbon, draft: OwnRibbon): AppBar {
    if (!changesBetween(base, draft).length) return bar;
    const buttonsOf = (ribbon: OwnRibbon) => new Map(ownButtons(ribbon).flatMap((each) => (sameBar(each.location, bar.location) ? [[each.id, each]] : [])));
    const [old, current] = [buttonsOf(base), buttonsOf(draft)];

    // The app shows the texts in the language of the user, or in another one where that is missing. Which one it is, only the texts tell.
    const unseenTexts = everyControl(bar).flatMap(({ id, label }) => {
        const button = old.get(id);
        return button ? textsOf(base, button, "LabelText").filter(({ text }) => text !== label) : [];
    });
    const unseenIn = (language: string | null) => unseenTexts.filter((each) => each.language === language).length;

    function labelFor(shown: string, was: OwnButton, is: OwnButton): string {
        const languages = textsOf(base, was, "LabelText").flatMap(({ language, text }) => (text === shown ? [language] : []));
        const [language] = languages.sort((a, b) => unseenIn(a) - unseenIn(b));
        const text = textsOf(draft, is, "LabelText").find((each) => each.language === language)?.text;
        // A text of Microsoft, or one the app does not have yet.
        return text ?? (was.label === is.label ? shown : is.label);
    }

    const known = new Map(everyControl(bar).flatMap(({ conditions }) => conditions.map((condition) => [conditionKey(condition), condition])));
    const conditionsIn = (ribbon: OwnRibbon) => {
        const commands = ownCommands(ribbon, known);
        return ({ command }: OwnButton) => commands.get(command ?? "")?.conditions ?? [];
    };
    const [oldConditions, newConditions] = [conditionsIn(base), conditionsIn(draft)];

    /** Dataverse adds a condition to every command. It stays. */
    function conditionsFor({ conditions }: BarControl, was: OwnButton, is: OwnButton): Condition[] {
        const own = new Set(oldConditions(was).map(conditionKey));
        const all = [...newConditions(is), ...conditions.filter((condition) => !own.has(conditionKey(condition)))];
        return CONDITION_TYPES.flatMap((type) => all.filter((condition) => condition.type === type));
    }

    const changed = (control: BarControl): BarControl[] => {
        const [was, is] = [old.get(control.id), current.get(control.id)];
        if (was && !is) return [];
        if (is && newConditions(is).some(isOldClientRule)) return [];
        const own = was && is && { label: labelFor(control.label, was, is), command: is.command, conditions: conditionsFor(control, was, is) };
        return [{ ...control, ...own, children: control.children.flatMap(changed) }];
    };
    const groups = bar.groups.map((group) => ({ ...group, controls: group.controls.flatMap(changed) }));
    const inApp = new Map(groups.flatMap(({ controls }) => controls).map((control) => [control.id, control]));

    const newControl = (button: OwnButton): BarControl => {
        const { id, label, icon, command, sequence } = button;
        return { id, label, icon, command, sequence, conditions: newConditions(button), children: [] };
    };
    const listsIn = (ribbon: OwnRibbon) => new Map(placedButtons(ribbon).map(({ id, action, list }) => [`${action}|${id}`, list]));
    const oldLists = listsIn(base);
    // Another bar may have a button with the same id.
    const placed = placedButtons(draft).filter(({ list }) => bar.groups.some((group) => group.list === list));
    /** What the app does not have of the published ribbon it will not have now either, unless the button goes elsewhere or Dataverse kept it back. */
    const controlOf = ({ id, action, list }: (typeof placed)[number]): BarControl | undefined => {
        const [was, is] = [old.get(id), current.get(id)];
        if (inApp.has(id) || !is || is.command === null || newConditions(is).some(isOldClientRule)) return inApp.get(id);
        const wasKeptBack = was && oldConditions(was).some(isOldClientRule);
        return wasKeptBack || oldLists.get(`${action}|${id}`) !== list ? newControl(is) : undefined;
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
