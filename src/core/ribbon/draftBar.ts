/** The bar as the app will show it once a draft is published. */
import { conditionKey, isOldClientRule, type Condition } from "./conditions";
import { everyControl, everyList, IN_EVERY_COMMAND, type AppBar, type BarContent, type BarControl, type BarGroup, type BarList } from "./appBar";
import { inOrder } from "./barOrder";
import { textsOf } from "./editing";
import { hiddenPlaces, placesOfHides } from "./hiding";
import { isModernGroup, numberOfGroup, sameBar } from "./location";
import { ownButtons, type OwnButton } from "./ownButtons";
import { conditionsWith, ownCommands } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { isRestyledIn } from "./restyling";
import { changesBetween } from "./ribbonChanges";
import { attributesOf } from "./ribbonEdits";

/** The order the app has them in. */
const CONDITION_TYPES = ["display", "enable"] as const;

/**
 * The buttons a draft hides stay in the bar with a mark, and so do those it shows again, without one.
 * @param base The published ribbon the draft was made from.
 * @param ofMicrosoft How the buttons look that the app does not have because the published ribbon hides them.
 */
export function draftBar(bar: AppBar, base: OwnRibbon, draft: OwnRibbon, ofMicrosoft?: BarContent): AppBar {
    const originals = ofMicrosoft && withOwnCommands(ofMicrosoft, bar, draft);
    const hides = { before: new Set(placesOfHides(base, bar.location)), now: new Set(placesOfHides(draft, bar.location)) };
    if (!hides.before.size && !hides.now.size) return isSame(base, draft) ? bar : changedBar(bar, bar, base, draft, originals);
    const complete = withOriginals(bar, hides, base, originals);
    const inApp = new Set(everyList(bar).map(({ id }) => id));
    const restored = new Set(everyList(complete).flatMap(({ id }) => (inApp.has(id) ? [] : [id])));
    // Hidden buttons count for the order of the others, so they must be there before the own ones move.
    const isDrawn = isSame(base, draft) && !ownButtons(base).some(({ list }) => list !== null && restored.has(list));
    if (isDrawn) return marked(complete, bar, base, draft);
    const changed = changedBar(complete, bar, base, draft, originals);
    const drawn = withOriginals(changed, hides, draft, originals);
    // A menu of Microsoft that takes the place of an own version again gets the own entries only now.
    const known = new Set(everyList(changed).map(({ id }) => id));
    const back = new Set(everyList(drawn).flatMap(({ id }) => (known.has(id) ? [] : [id])));
    const isLacking = ownButtons(draft).some(({ list }) => list !== null && back.has(list));
    return marked(isLacking ? changedBar(drawn, changed, draft, draft, originals) : drawn, bar, base, draft);
}

/** Whether a ribbon hides something the bar does not have, so that only `loadOriginals` can tell how it looks. */
export function lacksOriginals(bar: AppBar, ribbon: OwnRibbon): boolean {
    const known = new Set(everyControl(bar).map(({ id }) => id));
    // Of a button that has only been moved the app has the own one. The other one is needed once the user deletes that.
    const buttons = ownButtons(ribbon);
    for (const { id } of buttons) known.delete(id);
    // So is the one an own button, or another icon, has taken the place of.
    const isReplacing = buttons.some(({ list, location }) => list === null && sameBar(location, bar.location));
    return isReplacing || placesOfHides(ribbon, bar.location).some((id) => !known.has(id));
}

/** The originals as the app would have them with the commands and rules of the draft. */
function withOwnCommands(originals: BarContent, bar: AppBar, draft: OwnRibbon): BarContent {
    const conditionsOf = conditionsWith(draft, [...everyControl(originals), ...everyControl(bar)]);
    const inList = ({ controls, ...list }: BarList): BarList => ({
        ...list,
        controls: controls
            .map((control) => ({ ...control, conditions: conditionsOf(control), menu: control.menu?.map(inList) ?? null }))
            .filter(({ conditions }) => !conditions.some(isOldClientRule)),
    });
    return { ...originals, groups: originals.groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

/** Whether a button stands in a list. A modern command names a group by its number. */
const standsIn =
    ({ id, modern }: Pick<BarList, "id" | "modern">) =>
    ({ list }: OwnButton) =>
        list !== null && (list === id || list === modern);

const isSame = (base: OwnRibbon, draft: OwnRibbon) => !changesBetween(base, draft).length;

const isModern = ({ modern }: BarControl) => modern !== undefined;
const isOfRibbon = (control: BarControl) => !isModern(control);

function marked(bar: AppBar, inApp: AppBar, base: OwnRibbon, draft: OwnRibbon): AppBar {
    const [before, now] = [hiddenPlaces(base, bar.location), hiddenPlaces(draft, bar.location)];
    // What the app shows although the published ribbon hides it, it will go on showing.
    const shown = [...everyControl(inApp), ...inApp.groups].map(({ id }) => id);
    for (const id of shown) if (before.has(id)) now.delete(id);
    const inList = ({ controls, ...list }: BarList): BarList => {
        const all = controls.map((control) => ({
            ...control,
            ...(now.has(control.id) && { isHidden: true as const }),
            menu: control.menu?.map(inList) ?? null,
        }));
        return { ...list, controls: all.some(({ isHidden }) => isHidden) ? inOrder(all, []) : all };
    };
    // A group is not for the user to hide, so it just goes. The modern commands in it stay.
    const groups = bar.groups.flatMap((group) => {
        if (!now.has(group.id)) return [group];
        const { modern, controls } = group.list;
        const left = controls.filter(isModern);
        return modern !== undefined && left.length ? [modernOnly(modern, left)] : [];
    });
    return { ...bar, groups: groups.map((group) => ({ ...group, list: inList(group.list) })) };
}

/**
 * A bar with the buttons it lacks because they are hidden, where the original has them.
 * @param hides What the published ribbon hides, and what the draft does.
 * @param ribbon The one the bar was drawn from.
 */
function withOriginals(bar: AppBar, hides: { before: Set<string>; now: Set<string> }, ribbon: OwnRibbon, originals: BarContent | undefined): AppBar {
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
    const allOf = ({ controls, ...list }: BarList): BarList => ({ ...list, controls: controls.filter((control) => !known.has(control.id)).map(returning) });

    function inList({ controls, ...list }: BarList): BarList {
        const { id } = list;
        const original = lists.get(id) ?? [];
        const missing = ownLists.has(id) ? [] : original.filter((control) => isLeftOut(control) && !controls.some((each) => each.id === control.id));
        const added = new Set(own.filter(standsIn(list)).flatMap((button) => (button.isInline ? [] : [button.id])));
        const others = controls.filter((control) => !added.has(control.id) && isOfRibbon(control));
        for (const control of missing) others.splice(placeLike(original, others, control), 0, returning(control));
        const all = missing.length
            ? inOrder(
                  others,
                  controls.filter((control) => added.has(control.id) || isModern(control)),
              )
            : controls;
        return { ...list, controls: all.map((control) => ({ ...control, menu: control.menu?.map(inList) ?? null })) };
    }

    const groups = [...bar.groups];
    let at = 0;
    /** Until now, the modern commands in there have been a group of their own. */
    function bringBack(group: BarGroup, controls: BarControl[]) {
        const index = groups.findIndex(({ id }) => id === group.list.modern);
        const [modern] = index < 0 ? [] : groups.splice(index, 1);
        if (index >= 0 && index < at) at--;
        // The other groups of modern commands stand around it by their numbers.
        for (let next = groups[at]; next && isModernGroup(next.id) && numberOf(next) < numberOf(group); next = groups[at]) at++;
        groups.splice(at++, 0, { ...group, list: { ...group.list, controls: inOrder(controls, modern?.list.controls ?? []) } });
    }
    for (const group of originals.groups) {
        const index = groups.findIndex(({ id }) => id === group.id);
        if (index >= 0) at = index + 1;
        else if (hides.now.has(group.id)) continue;
        else if (hides.before.has(group.id)) bringBack(group, allOf(group.list).controls);
        // The app has no group without buttons.
        else if (group.list.controls.some(isLeftOut)) bringBack(group, []);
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
function changedBar(bar: AppBar, inApp: AppBar, base: OwnRibbon, draft: OwnRibbon, originals?: BarContent): AppBar {
    const [wasRestyled, isRestyled] = [isRestyledIn(base), isRestyledIn(draft)];
    const originalOf = (id: string) => originals && everyControl(originals).find((control) => control.id === id);
    // Another bar may have a button with the same id.
    const buttonsOf = (ribbon: OwnRibbon) => ownButtons(ribbon).filter(({ location }) => sameBar(location, bar.location));
    const buttons = buttonsOf(draft);
    const byId = (all: OwnButton[]) => new Map(all.map((button) => [button.id, button]));
    const [old, current] = [byId(buttonsOf(base)), byId(buttons)];

    /** The app falls back to no other language. Where a text is missing in the one of the user, it shows what the ribbon has instead. */
    function labelIn(ribbon: OwnRibbon, button: OwnButton): string {
        const texts = textsOf(ribbon, button, "LabelText");
        const text = texts.find(({ language }) => language === null || language === bar.language)?.text;
        const stored = attributesOf(ribbon, button).LabelText ?? button.id;
        return text ? (bar.texts[text] ?? text) : stored;
    }

    const known = new Map(everyControl(bar).flatMap(({ conditions }) => conditions.map((condition) => [conditionKey(condition), condition])));
    const conditionsIn = (ribbon: OwnRibbon) => {
        const commands = ownCommands(ribbon, known);
        return ({ command }: OwnButton) => commands.get(command ?? "")?.conditions ?? [];
    };
    const [oldConditions, newConditions] = [conditionsIn(base), conditionsIn(draft)];

    const isInEvery = ({ id }: Condition) => IN_EVERY_COMMAND.includes(id);
    /** Dataverse adds a condition to every command. It stays. */
    function conditionsFor({ conditions }: BarControl, was: OwnButton, is: OwnButton): Condition[] {
        // The ones of Microsoft go with its command.
        if (was.command !== is.command && !ownCommands(base).has(was.command ?? "")) return [...newConditions(is), ...conditions.filter(isInEvery)];
        const own = new Set(oldConditions(was).map(conditionKey));
        const all = [...newConditions(is), ...conditions.filter((condition) => !own.has(conditionKey(condition)))];
        return CONDITION_TYPES.flatMap((type) => all.filter((condition) => condition.type === type));
    }

    const controls = new Map(everyControl(bar).map((control) => [control.id, control]));
    const inAppOrder = new Map([...controls.keys()].map((id, index) => [id, index]));
    const listsInApp = new Set(everyList(inApp).map(({ id }) => id));

    /** What the app will have of an own button. Null when it will not have it at all. */
    function controlOf(button: OwnButton, isMenuNew: boolean): BarControl | null {
        const { id, icon, command, sequence, list, modern } = button;
        const [was, shown] = [old.get(id), controls.get(id)];
        if (button.isOff || newConditions(button).some(isOldClientRule)) return null;
        if (shown && was) {
            // Only the app knows how a text of Microsoft reads.
            const label = labelIn(base, was) === labelIn(draft, button) ? shown.label : labelIn(draft, button);
            const own = { label, command, conditions: conditionsFor(shown, was, button) };
            return { ...shown, ...own, icon, sequence, menu: listsOf(button, false), ...(modern && { modern }) };
        }
        // One of Microsoft that the draft has moved is the same button, unless its command is another one now.
        if (shown?.written && shown.command === command)
            return { ...shown, label: labelIn(draft, button), icon, sequence, menu: listsOf(button, false), written: undefined };
        // What the app does not have of the published ribbon it will not have now either, unless it goes elsewhere or Dataverse kept it back.
        const isNew = isMenuNew || !was || was.isOff || was.list !== list || oldConditions(was).some(isOldClientRule);
        if (!isNew || command === null) return null;
        const own = { label: labelIn(draft, button), icon, command, sequence, conditions: newConditions(button), menu: listsOf(button, true) };
        return { id, ...own, ...(modern && { modern }) };
    }

    const listsOf = ({ menu }: OwnButton, isMenuNew: boolean) => menu?.map((id) => filled({ id }, [], isMenuNew)) ?? null;

    /** A list with its own buttons. Those that are written into it keep their order, the others find their place by their number. */
    function filled(list: Omit<BarList, "controls">, others: BarControl[], isMenuNew: boolean): BarList {
        const own = (isInline: boolean) =>
            buttons
                .filter(standsIn(list))
                .filter((button) => button.isInline === isInline)
                .flatMap((button) => controlOf(button, isMenuNew) ?? []);
        // Modern ones may share a number. Then only the app knows their order.
        const placeInApp = ({ id }: BarControl) => inAppOrder.get(id) ?? Infinity;
        const added = own(false);
        const modern = [...others, ...added].filter(isModern).sort((a, b) => placeInApp(a) - placeInApp(b) || 0);
        return { ...list, controls: inOrder([...own(true), ...others.filter(isOfRibbon)], [...added.filter(isOfRibbon), ...modern]) };
    }

    const changed = (list: BarList) => withOwn(list, old);

    /**
     * A list with the own buttons where they stand now.
     * @param before Those that stand in it until now, so that they go.
     */
    function withOwn({ controls, ...list }: BarList, before: Map<string, OwnButton>): BarList {
        const others = controls.flatMap((control) => {
            const button = current.get(control.id);
            const was = before.get(control.id);
            // Everything but the icon is what Microsoft has.
            if (button && isRestyled(button)) return { ...((was && !wasRestyled(was) && originalOf(control.id)) || control), icon: button.icon };
            if (!button && was && wasRestyled(was)) return { ...control, icon: originalOf(control.id)?.icon ?? { kind: "unknown" as const } };
            // It takes the place of another one, and keeps it.
            if (button) return button.list === null ? (controlOf(button, false) ?? []) : [];
            const original = was?.list === null && originalOf(control.id);
            if (original) return { ...original, menu: original.menu?.map((each) => withOwn(each, new Map())) ?? null };
            return was ? [] : { ...control, menu: control.menu?.map((each) => withOwn(each, before)) ?? null };
        });
        // The app has nothing of what stands in a hidden menu.
        return filled(list, others, !listsInApp.has(list.id));
    }
    const groups = withModernGroups(bar.groups, buttons).map((group) => ({ ...group, list: changed(group.list) }));
    // One that is only there for modern commands goes with the last of them.
    return { ...bar, groups: groups.filter(({ id, list }) => !isModernGroup(id) || list.controls.length) };
}

/** The number of a group for modern commands. It is neither smaller nor greater than others when nobody knows it. */
const numberOf = ({ list }: BarGroup) => (list.modern === undefined ? NaN : numberOfGroup(list.modern));

const modernOnly = (id: string, controls: BarControl[]): BarGroup => ({ id, label: "", list: { id, modern: id, controls } });

/** With the groups only modern commands name, where their numbers put them. Of a group somebody has made in the ribbon nobody knows that number. */
function withModernGroups(groups: BarGroup[], buttons: OwnButton[]): BarGroup[] {
    const all = [...groups];
    const places = buttons.flatMap(({ list }) => (list !== null && isModernGroup(list) ? [list] : []));
    for (const modern of places) {
        if (all.some(({ list }) => list.modern === modern)) continue;
        const before = all.map((group) => numberOf(group) < numberOfGroup(modern)).lastIndexOf(true);
        all.splice(before + 1, 0, modernOnly(modern, []));
    }
    return all;
}
