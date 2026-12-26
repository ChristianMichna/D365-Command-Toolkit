/** Moves own buttons and menu entries, and deletes them. Every function returns a new ribbon, or the same one when there is nothing to change. */
import type { App } from "../apps";
import { element, elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { everyControl, everyList, type AppBar, type BarControl, type BarList } from "./appBar";
import { inOrder, numbersFor, ordersOf } from "./barOrder";
import { isModernGroup, sameBar } from "./location";
import { APP, BUTTONS_IN_GROUP, isModernPart } from "./modernParts";
import { CONTROLS, entriesOf, ownButtons, type OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey, referencesIn } from "./references";
import { attributesOf, isActionOf, mapInside, mapParts, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import { isNeededByTables, isOfOthersToo, type Surroundings } from "./surroundings";

/** Next to another button or entry, or at the end of a group or menu list. */
export type Place = { beside: string; side: "before" | "after" } | { into: string };

const withAttributes = (element: XmlElement, attributes: Record<string, string>): XmlElement => ({
    ...element,
    attributes: { ...element.attributes, ...attributes },
});

/**
 * Dataverse works off the actions by their sequence and drops one whose place is not there yet. So an action must come after the one
 * that creates its place, and all that build on it must come after it.
 */
export function inTime(ribbon: OwnRibbon, id: string, seen: string[] = []): OwnRibbon {
    const actions = ribbon.parts.filter(({ xml }) => xml.name === "CustomAction");
    const action = actions.find((part) => part.id === id);
    if (!action || seen.includes(id)) return ribbon;
    const sequenceOf = ({ xml }: RibbonPart) => Number(xml.attributes.Sequence);
    const creates = (part: RibbonPart, place: string) => definitionsIn(part.id, part.xml).some((each) => each.what === "place" && each.id === place);
    const creator = actions.find((part) => part !== action && creates(part, placeOf(action.xml)));
    const isEarly = creator !== undefined && sequenceOf(action) <= sequenceOf(creator);
    const sequence = isEarly ? sequenceOf(creator) + 1 : sequenceOf(action);
    const raised = isEarly ? mapParts(ribbon, (part) => (part === action ? withAttributes(part.xml, { Sequence: String(sequence) }) : part.xml)) : ribbon;
    const next = actions.filter((part) => part !== action && creates(action, placeOf(part.xml)));
    // All by the same amount: among buttons with the same number, the sequence of their actions decides.
    const shift = Math.max(0, sequence + 1 - Math.min(...next.map(sequenceOf)));
    const ids = new Set(next.map((part) => part.id));
    const shifted = shift
        ? mapParts(raised, (part) =>
              part.xml.name === "CustomAction" && ids.has(part.id) ? withAttributes(part.xml, { Sequence: String(sequenceOf(part) + shift) }) : part.xml,
          )
        : raised;
    return [...ids].reduce((result, each) => inTime(result, each, [...seen, id]), shifted);
}

/** Takes a button out of its action, and the action with it when nothing else is in there. */
export function takenOut(ribbon: OwnRibbon, button: ButtonName): { rest: OwnRibbon; control: XmlElement } | null {
    const part = ribbon.parts.find(isActionOf(button));
    const isIt = ({ name, attributes }: XmlElement) => CONTROLS.has(name) && attributes.Id === button.id;
    const control = part && withDescendants(part.xml).find(isIt);
    if (!control) return null;
    const isLeftEmpty = (element: XmlElement) => element.name === "CommandUIDefinition" && !elementsOf(element).length;
    const xml = mapInside(part.xml, (element) => (isIt(element) || isLeftEmpty(element) ? null : element));
    const parts = ribbon.parts.flatMap((each) => (each !== part ? [each] : elementsOf(xml).length ? [{ ...part, xml }] : []));
    return { rest: { ...ribbon, parts }, control };
}

/** A button with all own ones of its bar. */
function withNeighbours(ribbon: OwnRibbon, { id, action }: ButtonName): { button: OwnButton; all: OwnButton[] } | null {
    const buttons = ownButtons(ribbon);
    const button = buttons.find((each) => each.id === id && each.action === action);
    return button ? { button, all: buttons.filter(({ location }) => sameBar(location, button.location)) } : null;
}

/** Whether a list belongs to the menu of a button, or to a menu in there. */
function isWithin(list: string | null, button: OwnButton, all: OwnButton[], seen: string[] = []): boolean {
    const around = list !== null && !seen.includes(list) ? all.find(({ menu }) => menu?.includes(list)) : undefined;
    return around !== undefined && list !== null && (around === button || isWithin(around.list, button, all, [...seen, list]));
}

/**
 * Writes entries into a list of the own ribbon, also those that got there by actions of their own: only then their order is free.
 * @param added The index of the one that is new there, if any.
 */
function writeInto(ribbon: OwnRibbon, list: string, action: string, entries: OwnButton[], added?: number): OwnRibbon {
    const known = entries.map(({ sequence }) => sequence);
    const numbers = added === undefined ? known : numbersFor(known, added, 0, Infinity)[0];
    // Those that are there already may share a number, as they did before: a modern one goes by the numbers.
    const isInOrder = numbers?.every((number, each) => number !== null && number >= (numbers[each - 1] ?? -1) + (added === undefined ? 0 : 1));
    let rest = ribbon;
    const taken = new Map<OwnButton, XmlElement>();
    // The new one may still stand in the menu of another entry, so it goes first.
    const first = added === undefined ? [] : entries.slice(added, added + 1);
    for (const entry of new Set([...first, ...entries])) {
        const out = takenOut(rest, entry);
        if (out) taken.set(entry, out.control);
        rest = out?.rest ?? rest;
    }
    // Tools that go by the numbers must see the same order as the app.
    const numberOf = (index: number) => String(isInOrder ? numbers?.[index] : (index + 1) * 10);
    const controls = entries.flatMap((entry, index) => {
        const control = taken.get(entry);
        return control ? [withAttributes(control, { Sequence: numberOf(index) })] : [];
    });
    const isList = ({ name, attributes }: XmlElement) => name === "Controls" && attributes.Id === list;
    const filled = mapParts(rest, (part) =>
        isActionOf({ id: "", action })(part)
            ? mapInside(part.xml, (element) => (isList(element) ? { ...element, children: [...controls, ...element.children] } : element))
            : part.xml,
    );
    // In a broken ribbon the list may be there twice, or not where it should be. Nothing must get lost or double.
    return controlsOf(filled).length === controlsOf(ribbon).length ? inTime(filled, action) : ribbon;
}

const controlsOf = ({ parts }: OwnRibbon) => parts.flatMap(({ xml }) => withDescendants(xml)).filter(({ name }) => CONTROLS.has(name));

/** Lets the others in the list of a button keep their order when it goes. Some may have found their place only by its number. */
function settled(ribbon: OwnRibbon, name: ButtonName): OwnRibbon {
    const { button, all } = withNeighbours(ribbon, name) ?? { all: [] };
    const entries = button?.isInline && button.list !== null ? entriesOf(all, button.list) : [];
    return button && button.list !== null && entries.some(({ isInline }) => !isInline) ? writeInto(ribbon, button.list, button.action, entries) : ribbon;
}

const menuWith = (list: string | undefined, own: OwnButton[], bar: AppBar | null) =>
    own.find(({ menu }) => menu?.some((id) => id === list)) ?? (bar ? everyControl(bar) : []).find(({ menu }) => menu?.some(({ id }) => id === list));

/** Whether a list belongs to the menu of a modern command. Only modern ones can stand there. Null for a list of no menu. */
export function isMenuOfModern(ribbon: OwnRibbon, bar: AppBar | null, list: string): boolean | null {
    const menu = menuWith(list, ownButtons(ribbon), bar);
    return menu ? Boolean(menu.modern) : null;
}

/** The place an own button names to get into a list. Undefined where it cannot stand: a modern one needs the number of a group. */
const placeIn = ({ id, modern }: BarList, button: { modern?: unknown }): string | undefined => (button.modern ? modern : isModernGroup(id) ? undefined : id);

/** The next group on one side of a list that a button can stand in. That may be the list itself. */
export function nextGroup({ groups }: AppBar, list: string, isBefore: boolean, button: { modern?: unknown }): BarList | undefined {
    const lists = groups.map((group) => group.list);
    const at = lists.findIndex(({ id }) => id === list);
    const onSide = isBefore ? lists.slice(0, at + 1).reverse() : lists.slice(at);
    return onSide.find((each) => placeIn(each, button) !== undefined);
}

/** The free numbers behind one button and before another one, the last not included. With the same number, a modern one stands first. */
const roomBetween = (previous: BarOrder | undefined, next: BarOrder | undefined, first: Entry | undefined, last: Entry | undefined) => ({
    from: !previous ? 0 : first?.modern ? Math.floor(previous.order) + 1 : Math.ceil(previous.order),
    to: !next ? Infinity : last?.modern && !next.isModern ? Math.floor(next.order) + 1 : Math.ceil(next.order),
});
interface BarOrder {
    order: number;
    isModern: boolean;
}

/** A button in a list of the bar. */
interface Entry extends Pick<BarControl, "id" | "sequence" | "modern" | "isHidden"> {
    /** Null for one whose number is given. */
    own: OwnButton | null;
}

type Shown = Omit<Entry, "own">;

/** The buttons of a list, with the numbers the own ones have in the ribbon. */
const entriesIn = ({ id: list, modern: place, controls }: Omit<BarList, "controls"> & { controls: Shown[] }, all: OwnButton[]): Entry[] =>
    controls.map(({ id, sequence, modern, isHidden }) => {
        const own = all.find((each) => each.id === id && (each.list === list || each.list === place)) ?? null;
        return { id, sequence: own ? own.sequence : sequence, modern, isHidden, own };
    });

/** The numbers that could bring an own button between others, by the ids. The own ones next to it may get other ones, too. */
function numbersWith(button: Entry, before: Entry[], behind: Entry[]): Array<Map<string, number>> {
    const orders = ordersOf([...before, ...behind].map(({ sequence }) => sequence));
    const orderAt = (index: number, entry: Entry | undefined): BarOrder | undefined =>
        entry && { order: orders[index] ?? 0, isModern: entry.modern !== undefined };
    const previous = before.map(({ own }) => own === null).lastIndexOf(true);
    const next = behind.findIndex(({ own }) => own === null);
    const run = [...before.slice(previous + 1), button, ...(next < 0 ? behind : behind.slice(0, next))];
    const { from, to } = roomBetween(orderAt(previous, before[previous]), orderAt(before.length + next, behind[next]), run[0], run.at(-1));
    const sequences = run.map(({ sequence }) => sequence);
    return numbersFor(sequences, run.indexOf(button), from, to).map((numbers) => new Map(run.map(({ id }, index) => [id, numbers[index] ?? 0])));
}

const withNumbers = (ribbon: OwnRibbon, entries: Entry[], numbers: Map<string, number>): OwnRibbon =>
    entries.reduce((result, { id, own }) => (own && numbers.has(id) ? withAttribute(result, own, "Sequence", String(numbers.get(id))) : result), ribbon);

/** Whether the app would show a list in this order. */
function isOrder(entries: Entry[]): boolean {
    // Modern ones may share a number. Then they stand the way they are here.
    const isAdded = ({ own, modern }: Entry) => own !== null || modern !== undefined;
    const inApp = inOrder(
        entries.filter((entry) => !isAdded(entry)),
        entries.filter(isAdded),
    );
    return inApp.every((entry, index) => entry === entries[index]) && entries.every(({ own, sequence }) => !own?.modern || (sequence ?? 0) < BUTTONS_IN_GROUP);
}

/** Whether no button is only for another app. An entry for another one than its menu would show nowhere. */
const areFor = (ribbon: OwnRibbon, buttons: OwnButton[], app: string): boolean =>
    buttons.every((each) => [undefined, app].includes(attributesOf(ribbon, each)[APP.name]));
const entriesWithin = (button: OwnButton, all: OwnButton[]) => all.filter((each) => isWithin(each.list, button, all));

/** Whether an app can show everything in the menu of a button. */
export function fitsApp(ribbon: OwnRibbon, name: ButtonName, app: App): boolean {
    const { button, all } = withNeighbours(ribbon, name) ?? { all: [] };
    return button !== undefined && areFor(ribbon, entriesWithin(button, all), app.name);
}

/** Lets only one app show a new modern command, or every app. Dataverse takes no other one once the command is there. */
export const setApp = (ribbon: OwnRibbon, button: ButtonName, app: App | null): OwnRibbon =>
    withAttribute(withAttribute(ribbon, button, APP.name, app?.name ?? null), button, APP.id, app?.id ?? null);

/**
 * Puts a button beside another one of the bar or of a menu, or into a list. Where the numbers of Microsoft's buttons leave no room, or the
 * button cannot stand, it goes on to the next place on that side. Without any, it stays. A menu only takes entries of its own kind.
 * @param bar Null while it is not there. Own menus are in the ribbon itself, everything else only the bar knows.
 */
export function moveButton(ribbon: OwnRibbon, bar: AppBar | null, name: ButtonName, place: Place, surroundings: Surroundings | null): OwnRibbon {
    const start = settled(ribbon, name);
    const { button, all } = withNeighbours(start, name) ?? { all: [] };
    const isMeant = (id: string, controls: Array<{ id: string }>) => ("into" in place ? id === place.into : controls.some((each) => each.id === place.beside));
    const isBefore = "side" in place && place.side === "before";
    const meant = bar && everyList(bar).find(({ id, controls }) => isMeant(id, controls));
    const menuList = all.flatMap(({ menu }) => menu ?? []).find((id) => isMeant(id, entriesOf(all, id)));
    const menuId = menuList ?? meant?.id;
    const menu = menuWith(menuId, all, bar);
    // Dataverse keeps the bar a modern command was made for.
    if (!button || button.list === null || (button.modern && !button.location)) return ribbon;
    if (menuId === undefined || (menu && Boolean(menu.modern) !== Boolean(button.modern))) return ribbon;
    // Dataverse keeps the app, too.
    if (menu?.modern?.app && !areFor(start, [button, ...entriesWithin(button, all)], menu.modern.app)) return ribbon;
    const inApp = bar && meant && !menu ? nextGroup(bar, meant.id, isBefore, button) : meant;
    const list = menu ? menuId : inApp ? placeIn(inApp, button) : undefined;
    if (list === undefined || isWithin(list, button, all)) return ribbon;
    if ("beside" in place && place.beside === button.id) return ribbon;
    const indexIn = (others: Array<{ id: string }>) => {
        // Coming from another group, it goes to the near end.
        if (inApp !== meant) return isBefore ? others.length : 0;
        const index = "beside" in place ? others.findIndex(({ id }) => id === place.beside) : -1;
        return index < 0 ? others.length : isBefore ? index : index + 1;
    };

    const entries = inApp ? entriesIn(inApp, all).filter(({ id }) => id !== button.id) : [];
    const moved: Entry = { id: button.id, sequence: button.sequence, modern: button.modern, own: button };

    const writtenIn = all.find((each) => each.menu?.includes(list) || (each.isInline && each.list === list))?.action;
    if (writtenIn !== undefined) {
        const ofRibbon = entriesOf(all, list).filter((each) => each !== button);
        const isMixed = entries.some(({ modern }) => modern);
        const at = indexIn(entries);
        const index = isMixed ? entries.slice(0, at).filter(({ own }) => own && ofRibbon.includes(own)).length : indexIn(ofRibbon);
        const written = writeInto(start, list, writtenIn, [...ofRibbon.slice(0, index), button, ...ofRibbon.slice(index)], index);
        if (written === start) return ribbon;
        if (!isMixed || !inApp) return written;
        // The modern ones there go by the numbers, which may be other ones now. And some buttons are part of another action.
        const wanted = entriesIn({ ...inApp, controls: [...entries.slice(0, at), moved, ...entries.slice(at)] }, ownButtons(written));
        return isOrder(wanted) ? written : withNumbers(written, wanted, new Map(wanted.map(({ id }, each) => [id, (each + 1) * 10])));
    }

    if (!bar || !inApp) return ribbon;
    for (let at = indexIn(entries); at >= 0 && at <= entries.length; at += isBefore ? -1 : 1) {
        const [before, behind] = [entries.slice(0, at), entries.slice(at)];
        // The app gets no hidden button, so modern ones may only fit when those do not count.
        const isShown = ({ isHidden }: Entry) => !isHidden;
        const numbers = [...numbersWith(moved, before, behind), ...numbersWith(moved, before.filter(isShown), behind.filter(isShown))];
        const fitting = numbers.find((each) =>
            isOrder([...before, moved, ...behind].map((entry) => ({ ...entry, sequence: each.get(entry.id) ?? entry.sequence }))),
        );
        if (fitting) {
            return addedTo(withNumbers(start, [...entries, moved], fitting), list, button, surroundings);
        }
    }
    return ribbon;
}

/** Lets the action of a button put it into a list. One that shares its action with others gets an action of its own. */
export function addedTo(ribbon: OwnRibbon, list: string, button: ButtonName, surroundings: Surroundings | null): OwnRibbon {
    const taken = takenOut(ribbon, button);
    if (!taken) return ribbon;
    const Location = `${list}._children`;
    if (!taken.rest.parts.some(isActionOf(button))) {
        const placed = mapParts(ribbon, (part) => (isActionOf(button)(part) ? withAttributes(part.xml, { Location }) : part.xml));
        return inTime(placed, button.action);
    }
    const { rest, control } = taken;
    const definition = element("CommandUIDefinition", {}, [control]);
    const { modern, location } = ribbon.parts.find(isActionOf(button))?.xml.attributes ?? {};
    if (modern !== undefined && location !== undefined) {
        // The way they are loaded.
        const xml = element("CustomAction", { Id: button.id, Location, Sequence: "100", modern, location }, [definition]);
        return { ...rest, parts: [...rest.parts, { id: button.id, xml }] };
    }
    const id = newId(rest, `${button.id.replace(/\.Button$/, "")}.CustomAction`, surroundings);
    const xml = element("CustomAction", { Id: id, Location, Sequence: "100" }, [definition]);
    return inTime({ ...rest, parts: [...rest.parts, { id, xml }] }, id);
}

/** A version from the history, without deleting what others use meanwhile: modern rules, and what tables need from the ribbon of no table. */
export function withPartsOfOthers(version: OwnRibbon, published: OwnRibbon, surroundings: Surroundings | null): OwnRibbon {
    if (!surroundings) return version;
    const keysIn = ({ id, xml }: RibbonPart) => definitionsIn(id, xml).map(referenceKey);
    const isShared = (part: RibbonPart) =>
        keysIn(part).some((key) => (isModernPart(part) ? isOfOthersToo(surroundings, key) : isNeededByTables(surroundings, key)));
    const lacking = published.parts.filter(({ id, xml }) => !version.parts.some((part) => part.id === id && part.xml.name === xml.name));
    const kept = lacking.filter(isShared);
    // A command needs its rules. The loop goes on over what it adds.
    for (const { xml } of kept) {
        const needed = new Set(referencesIn(xml).map(referenceKey));
        kept.push(...lacking.filter((part) => !kept.includes(part) && keysIn(part).some((key) => needed.has(key))));
    }
    return kept.length ? { ...version, parts: [...version.parts, ...kept] } : version;
}

/** Deletes a button with its entries, its command, its rules and its texts, unless something else uses them. */
export function deleteButton(ribbon: OwnRibbon, name: ButtonName, surroundings: Surroundings | null): OwnRibbon {
    const before = withNeighbours(ribbon, name);
    let rest = settled(ribbon, name);
    const { button, all } = withNeighbours(rest, name) ?? { all: [] };
    if (!button || !before) return ribbon;
    // In a broken ribbon, where two menus have the same list, settling may give it to the other one.
    const inside = entriesWithin(before.button, before.all).map(({ id }) => id);
    const inMenus = entriesWithin(button, all).filter(({ id, isInline }) => !isInline && inside.includes(id));
    const unused = [...inMenus, button].flatMap((each) => {
        const taken = takenOut(rest, each);
        rest = taken?.rest ?? rest;
        return taken ? referencesIn(taken.control) : [];
    });
    return withoutUnused(rest, unused, surroundings);
}
