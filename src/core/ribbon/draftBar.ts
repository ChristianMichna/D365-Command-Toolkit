/** The bar as the app will show it once a draft is published. */
import { conditionKey, isOldClientRule, type Condition } from "./conditions";
import { everyControl, everyList, type AppBar, type BarControl, type BarList } from "./appBar";
import { sortedIn } from "./barOrder";
import { textsOf, type ButtonText } from "./editing";
import { hiddenPlaces, placesOfHides } from "./hiding";
import { sameBar } from "./location";
import { ownButtons, type OwnButton } from "./ownButtons";
import { conditionsWith, ownCommands } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { isRestyledIn } from "./restyling";
import { changesBetween } from "./ribbonChanges";

/** The order the app has them in. */
const CONDITION_TYPES = ["display", "enable"] as const;

/**
 * The buttons a draft hides stay in the bar with a mark, and so do those it shows again, without one.
 * @param base The published ribbon the draft was made from.
 * @param ofMicrosoft How the buttons look that the app does not have because the published ribbon hides them.
 */
export function draftBar(bar: AppBar, base: OwnRibbon, draft: OwnRibbon, ofMicrosoft?: AppBar): AppBar {
    const originals = ofMicrosoft && withOwnCommands(ofMicrosoft, bar, draft);
    const hides = { before: new Set(placesOfHides(base)), now: new Set(placesOfHides(draft)) };
    if (!hides.before.size && !hides.now.size) return isSame(base, draft) ? bar : changedBar(bar, bar, base, draft, originals);
    const complete = withOriginals(bar, hides, base, originals);
    const inApp = new Set(everyList(bar).map(({ id }) => id));
    const restored = new Set(everyList(complete).flatMap(({ id }) => (inApp.has(id) ? [] : [id])));
    // Hidden buttons count for the order of the others, so they must be there before the own ones move.
    const isDrawn = isSame(base, draft) && !ownButtons(base).some(({ list }) => list !== null && restored.has(list));
    return marked(isDrawn ? complete : withOriginals(changedBar(complete, bar, base, draft, originals), hides, draft, originals), bar, base, draft);
}

/** The originals as the app would have them with the commands and rules of the draft. */
function withOwnCommands(originals: AppBar, bar: AppBar, draft: OwnRibbon): AppBar {
    const conditionsOf = conditionsWith(draft, [...everyControl(originals), ...everyControl(bar)]);
    const inList = ({ id, controls }: BarList): BarList => ({
        id,
        controls: controls
            .map((control) => ({ ...control, conditions: conditionsOf(control), menu: control.menu?.map(inList) ?? null }))
            .filter(({ conditions }) => !conditions.some(isOldClientRule)),
    });
    return { ...originals, groups: originals.groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

const isSame = (base: OwnRibbon, draft: OwnRibbon) => !changesBetween(base, draft).length;

function marked(bar: AppBar, inApp: AppBar, base: OwnRibbon, draft: OwnRibbon): AppBar {
    const [before, now] = [hiddenPlaces(base), hiddenPlaces(draft)];
    // What the app shows although the published ribbon hides it, it will go on showing.
    const shown = [...everyControl(inApp), ...inApp.groups].map(({ id }) => id);
    for (const id of shown) if (before.has(id)) now.delete(id);
    const inList = ({ id, controls }: BarList): BarList => ({
        id,
        controls: controls.map((control) => ({
            ...control,
            ...(now.has(control.id) && { isHidden: true }),
            menu: control.menu?.map(inList) ?? null,
        })),
    });
    // A group is not for the user to hide, so it just goes.
    const groups = bar.groups.filter(({ id }) => !now.has(id));
    return { ...bar, groups: groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

/**
 * A bar with the buttons it lacks because they are hidden, where the original has them.
 * @param hides What the published ribbon hides, and what the draft does.
 * @param ribbon The one the bar was drawn from.
 */
function withOriginals(bar: AppBar, hides: { before: Set<string>; now: Set<string> }, ribbon: OwnRibbon, originals: AppBar | undefined): AppBar {
    if (!originals) return bar;
    const isRestyled = isRestyledIn(ribbon);
    const inBar = ownButtons(ribbon).filter(({ location }) => sameBar(location, bar.location));
    const own = inBar.filter((button) => !isRestyled(button));
    const icons = new Map(inBar.filter(isRestyled).map(({ id, icon }) => [id, icon]));
    const ownLists = new Set(own.flatMap(({ menu }) => menu ?? []));
    const known = new Set([...everyControl(bar), ...own].map(({ id }) => id));
    const isLeftOut = ({ id }: BarControl) => (hides.before.has(id) || hides.now.has(id)) && !known.has(id);
    const lists = new Map(everyList(originals).map(({ id, controls }) => [id, controls]));

    /** A button comes back with its entries, but not with those that stand somewhere else now. */
    const returning = (control: BarControl): BarControl => ({
        ...control,
        icon: icons.get(control.id) ?? control.icon,
        menu: control.menu?.map(allOf) ?? null,
    });
    const allOf = ({ id, controls }: BarList): BarList => ({ id, controls: controls.filter((control) => !known.has(control.id)).map(returning) });

    function inList({ id, controls }: BarList): BarList {
        const original = lists.get(id) ?? [];
        const missing = ownLists.has(id) ? [] : original.filter((control) => isLeftOut(control) && !controls.some((each) => each.id === control.id));
        const added = new Set(own.flatMap((button) => (button.list === id && !button.isInline ? [button.id] : [])));
        const others = controls.filter((control) => !added.has(control.id));
        for (const control of missing) others.splice(placeLike(original, others, control), 0, returning(control));
        const all = missing.length
            ? sortedIn(
                  others,
                  controls.filter((control) => added.has(control.id)),
              )
            : controls;
        return { id, controls: all.map((control) => ({ ...control, menu: control.menu?.map(inList) ?? null })) };
    }

    const groups = [...bar.groups];
    let at = 0;
    for (const group of originals.groups) {
        const index = groups.findIndex(({ id }) => id === group.id);
        if (index >= 0) at = index + 1;
        else if (hides.now.has(group.id)) continue;
        else if (hides.before.has(group.id)) groups.splice(at++, 0, { ...group, list: allOf(group.list) });
        // The app has no group without buttons.
        else if (group.list.controls.some(isLeftOut)) groups.splice(at++, 0, { ...group, list: { id: group.list.id, controls: [] } });
    }
    return { ...bar, groups: groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

/** Where a control goes that the others lack: behind the one it follows in the original, among those only this table has by its number. */
function placeLike(original: BarControl[], others: BarControl[], control: BarControl): number {
    const ids = original.map(({ id }) => id);
    const before = ids.slice(0, ids.indexOf(control.id)).reverse();
    const places = before.map((id) => others.findIndex((other) => other.id === id));
    let at = (places.find((place) => place >= 0) ?? -1) + 1;
    const isSmaller = ({ id, sequence }: BarControl) => !ids.includes(id) && (sequence ?? Infinity) <= (control.sequence ?? Infinity);
    for (let next = others[at]; next && isSmaller(next); next = others[at]) at++;
    return at;
}

/**
 * @param bar What the app has, with the hidden buttons.
 * @param inApp Only what the app has.
 * @param originals Knows how a button of Microsoft looks that comes back.
 */
function changedBar(bar: AppBar, inApp: AppBar, base: OwnRibbon, draft: OwnRibbon, originals?: AppBar): AppBar {
    const [wasRestyled, isRestyled] = [isRestyledIn(base), isRestyledIn(draft)];
    const originalOf = (id: string) => originals && everyControl(originals).find((control) => control.id === id);
    // Another bar may have a button with the same id.
    const buttonsOf = (ribbon: OwnRibbon) => ownButtons(ribbon).filter(({ location }) => sameBar(location, bar.location));
    const buttons = buttonsOf(draft);
    const byId = (all: OwnButton[]) => new Map(all.map((button) => [button.id, button]));
    const [old, current] = [byId(buttonsOf(base)), byId(buttons)];

    // The app shows the texts in the language of the user. Which one it is, only the texts tell.
    const unseenTexts = everyControl(bar).flatMap(({ id, label }) => {
        const button = old.get(id);
        return button ? textsOf(base, button, "LabelText").filter(({ text }) => text !== label) : [];
    });
    const unseenIn = (language: string | null) => unseenTexts.filter((each) => each.language === language).length;

    function labelFor(shown: string, was: OwnButton, is: OwnButton): string {
        const languages = textsOf(base, was, "LabelText").flatMap(({ language, text }) => (text === shown ? [language] : []));
        const [language] = languages.sort((a, b) => unseenIn(a) - unseenIn(b));
        const texts = textsOf(draft, is, "LabelText");
        // A text for everybody may have got languages.
        const isLikelier = (a: ButtonText, b: ButtonText) => unseenIn(a.language) - unseenIn(b.language);
        const text = (language === null ? texts.sort(isLikelier)[0] : texts.find((each) => each.language === language))?.text;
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

    const controls = new Map(everyControl(bar).map((control) => [control.id, control]));
    const listsInApp = new Set(everyList(inApp).map(({ id }) => id));

    /** What the app will have of an own button. Null when it will not have it at all. */
    function controlOf(button: OwnButton, isMenuNew: boolean): BarControl | null {
        const { id, label, icon, command, sequence, list } = button;
        const [was, shown] = [old.get(id), controls.get(id)];
        if (newConditions(button).some(isOldClientRule)) return null;
        if (shown && was) {
            const own = { label: labelFor(shown.label, was, button), command, conditions: conditionsFor(shown, was, button) };
            return { ...shown, ...own, icon, sequence, menu: listsOf(button, false) };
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
            const was = old.get(control.id);
            // Everything but the icon is what Microsoft has.
            if (button && isRestyled(button)) return { ...((was && !wasRestyled(was) && originalOf(control.id)) || control), icon: button.icon };
            if (!button && was && wasRestyled(was)) return { ...control, icon: originalOf(control.id)?.icon ?? { kind: "unknown" as const } };
            // It takes the place of another one, and keeps it.
            if (button) return button.list === null ? (controlOf(button, false) ?? []) : [];
            return was ? [] : { ...control, menu: control.menu?.map(changed) ?? null };
        });
        // The app has nothing of what stands in a hidden menu.
        return filled(id, others, !listsInApp.has(id));
    }
    return { ...bar, groups: bar.groups.map((group) => ({ ...group, list: changed(group.list) })) };
}
