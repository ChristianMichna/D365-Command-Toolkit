/** The bar as the app will show it once a draft is published. */
import { conditionKey, isOldClientRule, type Condition } from "./conditions";
import { everyControl, type AppBar, type BarControl, type BarList } from "./appBar";
import { sortedIn } from "./barOrder";
import { textsOf } from "./editing";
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
    // Another bar may have a button with the same id.
    const buttonsOf = (ribbon: OwnRibbon) => ownButtons(ribbon).filter(({ location }) => sameBar(location, bar.location));
    const buttons = buttonsOf(draft);
    const byId = (all: OwnButton[]) => new Map(all.map((button) => [button.id, button]));
    const [old, current] = [byId(buttonsOf(base)), byId(buttons)];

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

    const inApp = new Map(everyControl(bar).map((control) => [control.id, control]));

    /** What the app will have of an own button. Null when it will not have it at all. */
    function controlOf(button: OwnButton, isMenuNew: boolean): BarControl | null {
        const { id, label, icon, command, sequence, list } = button;
        const [was, shown] = [old.get(id), inApp.get(id)];
        if (newConditions(button).some(isOldClientRule)) return null;
        if (shown && was) {
            const own = { label: labelFor(shown.label, was, button), command, conditions: conditionsFor(shown, was, button) };
            const isIconNew = JSON.stringify(was.icon) !== JSON.stringify(icon);
            return { ...shown, ...own, icon: isIconNew ? icon : shown.icon, sequence, menu: listsOf(button, false) };
        }
        // What the app does not have of the published ribbon it will not have now either, unless it goes elsewhere or Dataverse kept it back.
        const isNew = isMenuNew || !was || was.list !== list || oldConditions(was).some(isOldClientRule);
        if (!isNew || command === null) return null;
        return { id, label, icon, command, sequence, conditions: newConditions(button), menu: listsOf(button, true) };
    }

    const listsOf = ({ menu }: OwnButton, isMenuNew: boolean) => menu?.map((id) => filled(id, [], isMenuNew)) ?? null;

    /** A list with its own buttons. Those that are written into it keep their order, the others find their place by their number. */
    function filled(id: string, others: BarControl[], isMenuNew: boolean): BarList {
        const own = (isInline: boolean) =>
            buttons.filter((button) => button.list === id && button.isInline === isInline).flatMap((button) => controlOf(button, isMenuNew) ?? []);
        return { id, controls: sortedIn([...own(true), ...others], own(false)) };
    }

    /** A list of the app with the own buttons where they stand now. */
    function changed({ id, controls }: BarList): BarList {
        const others = controls.flatMap((control) => {
            const button = current.get(control.id);
            // It takes the place of another one, and keeps it.
            if (button) return button.list === null ? (controlOf(button, false) ?? []) : [];
            return old.has(control.id) ? [] : { ...control, menu: control.menu?.map(changed) ?? null };
        });
        return filled(id, others, false);
    }
    return { ...bar, groups: bar.groups.map((group) => ({ ...group, list: changed(group.list) })) };
}
