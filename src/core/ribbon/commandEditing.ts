/** What a click on a button does and when the button appears. Both belong to its command. */
import { element, elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { libraryReference, type Condition } from "./conditions";
import { GROUP_AT_TOP } from "./appBar";
import { contextOf, firstModernGroup, sameBar, type BarLocation } from "./location";
import { ownButtons, type OwnButton } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";
import { BUTTONS_IN_GROUP, isModernPart, MODERN, PARAMETERS } from "./modernParts";
import { FORMULA } from "./ownChains";
import { withParameters, type Parameter } from "./parameters";
import { commandsOf, referenceKey, referencesIn } from "./references";
import { changesBetween } from "./ribbonChanges";
import { attributesOf, isActionOf, isFree, mapParts, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import { isOfOthersToo, type Surroundings } from "./surroundings";
import { nameInIds } from "./wholeApp";

/** Where new buttons go: into the group of the most common buttons. Every table has it. At the very top there is one for own buttons. */
const LISTS: Record<BarLocation, (table: string) => string> = {
    form: (table) => `Mscrm.Form.${table}.MainTab.Save.Controls`,
    view: (table) => `Mscrm.HomepageGrid.${table}.MainTab.Management.Controls`,
    subgrid: (table) => `Mscrm.SubGrid.${table}.MainTab.Management.Controls`,
    top: () => `${GROUP_AT_TOP}.Controls`,
};
/** A number behind most buttons of Microsoft and all own ones. */
const nextNumber = (ribbon: OwnRibbon, location: BarLocation) =>
    Math.max(90, ...ownButtons(ribbon).flatMap((button) => (sameBar(button.location, location) ? [button.sequence ?? 0] : []))) + 10;

export interface NewButton {
    kind: "button" | "menu";
    location: BarLocation;
    prefix: string;
    label: string;
    /** Whether it becomes a modern command. */
    isModern: boolean;
}

/** An empty command, with its lists in the order they are loaded in. */
const emptyCommand = (id: string, marks: Record<string, string> = {}) => ({
    id,
    xml: element("CommandDefinition", { Id: id, ...marks }, [element("EnableRules", {}), element("DisplayRules", {}), element("Actions", {})]),
});

/** Adds a modern command. Its button, its action and its command have the same id, because Dataverse keeps them as one. */
function addModern(
    ribbon: OwnRibbon,
    published: OwnRibbon,
    { kind, location, prefix, label }: NewButton,
    surroundings: Surroundings,
): { ribbon: OwnRibbon; button: ButtonName } {
    const { table } = ribbon;
    const idOf = (name: string) => `${prefix}_${table}.${name}!${table}!${contextOf(location)}`;
    const start = kind === "menu" ? "Menu" : "Button";
    let count = 1;
    while (![ribbon, published].every((each) => isFree(each, idOf(`${start}${count}`), surroundings))) count++;
    const [id, group] = [idOf(`${start}${count}`), idOf(`${start}${count}.Group`)];
    const marks = { [MODERN]: "true" };
    const says = { Id: id, Command: id, LabelText: label, Sequence: String(Math.min(nextNumber(ribbon, location), BUTTONS_IN_GROUP - 1)) };
    const section = () => element("MenuSection", { Id: `${group}.Section`, Sequence: "10" }, [element("Controls", { Id: group })]);
    const control = kind === "menu" ? element("FlyoutAnchor", says, [element("Menu", { Id: `${id}.Menu` }, [section()])]) : element("Button", says);
    const place = { Id: id, Location: `${firstModernGroup(location)}._children`, Sequence: "100", ...marks, location: String(contextOf(location)) };
    const action = { id, xml: element("CustomAction", place, [element("CommandUIDefinition", {}, [control])]) };
    return { ribbon: { ...ribbon, parts: [...ribbon.parts, action, emptyCommand(id, marks)] }, button: { id, action: id } };
}

/**
 * Adds a button with a command that does nothing yet, or a menu without entries.
 * @param published Its ids are taken too: the same one again would look like the old button with changes.
 */
export function addButton(ribbon: OwnRibbon, published: OwnRibbon, wanted: NewButton, surroundings: Surroundings): { ribbon: OwnRibbon; button: ButtonName } {
    const { kind, location, prefix, label, isModern } = wanted;
    if (isModern) return addModern(ribbon, published, wanted, surroundings);
    const start = [prefix, nameInIds(ribbon.table), kind === "menu" ? "Menu" : "Button"].filter(Boolean).join(".");
    let count = 1;
    const idOf = (part: string) => `${start}${count}.${part}`;
    const isUnused = (part: string) => [ribbon, published].every((each) => isFree(each, idOf(part), surroundings));
    const parts = ["Button", "CustomAction", "Command", ...(kind === "menu" ? ["Menu", "Section", "Controls"] : [])];
    while (!parts.every(isUnused)) count++;
    const [button, action, command] = [idOf("Button"), idOf("CustomAction"), idOf("Command")];
    const attributes = { Id: button, Command: command, LabelText: label, TemplateAlias: "o1", Sequence: String(nextNumber(ribbon, location)) };
    const section = () => element("MenuSection", { Id: idOf("Section"), Sequence: "10" }, [element("Controls", { Id: idOf("Controls") })]);
    const control = kind === "menu" ? element("FlyoutAnchor", attributes, [element("Menu", { Id: idOf("Menu") }, [section()])]) : element("Button", attributes);
    const place = { Id: action, Location: `${LISTS[location](ribbon.table)}._children`, Sequence: "100" };
    const added = [{ id: action, xml: element("CustomAction", place, [element("CommandUIDefinition", {}, [control])]) }, emptyCommand(command)];
    return { ribbon: { ...ribbon, parts: [...ribbon.parts, ...added] }, button: { id: button, action } };
}

/** The command of a button, and whether others run it too. Null for one that is not part of this ribbon. */
export function commandOf(ribbon: OwnRibbon, button: ButtonName, surroundings: Surroundings) {
    const name = attributesOf(ribbon, button).Command?.toLowerCase();
    const command = ribbon.parts.find(({ id, xml }) => xml.name === "CommandDefinition" && id.toLowerCase() === name);
    if (!command) return null;
    const runs = ribbon.parts.flatMap(({ xml }) => withDescendants(xml)).flatMap(commandsOf);
    const isShared =
        runs.filter((each) => each.toLowerCase() === name).length > 1 || isOfOthersToo(surroundings, referenceKey({ what: "command", id: command.id }));
    return { ...command, isShared };
}

/** How a command is called that a button has got instead of the one of Microsoft. */
const copiedName = ({ id }: Pick<ButtonName, "id">) => `.${id}.Command`;
/** Whether a button of Microsoft runs a command this ribbon has made for it. */
export const hasCopiedCommand = ({ id, command }: Pick<OwnButton, "id" | "command">): boolean => command?.includes(copiedName({ id })) ?? false;

/**
 * Gives a button that runs a command of Microsoft one of its own that does the same, so that it can change. Other buttons keep the one of
 * Microsoft.
 */
function withOwnCommand(ribbon: OwnRibbon, button: ButtonName, known: Record<string, XmlElement>, prefix: string, surroundings: Surroundings): OwnRibbon {
    const command = known[attributesOf(ribbon, button).Command ?? ""];
    if (!command || commandOf(ribbon, button, surroundings)) return ribbon;
    const id = newId(ribbon, `${prefix}${copiedName(button)}`, surroundings);
    const xml = { ...command, attributes: { ...command.attributes, Id: id } };
    const pointed = withAttribute(ribbon, button, "Command", id);
    return { ...pointed, parts: [...pointed.parts, { id, xml }] };
}

/**
 * Whether the command of a button names a condition itself. Dataverse adds some to every command, and a few commands of Microsoft name one that
 * belongs to another table. Nobody can take those away.
 * @param known What the commands of the bar are made of.
 */
export const namesCondition = (ribbon: OwnRibbon, { command }: Pick<OwnButton, "command">, known: Record<string, XmlElement>, { type, id }: ConditionName) => {
    const own = ribbon.parts.find((part) => part.xml.name === "CommandDefinition" && part.id.toLowerCase() === command?.toLowerCase());
    const xml = own?.xml ?? known[command ?? ""];
    const key = referenceKey({ what: RULES[type].what, id });
    return xml !== undefined && referencesIn(xml).some((each) => referenceKey(each) === key);
};

/**
 * Changes what a command says. One of Microsoft becomes an own one for that, unless nothing changes.
 * @param known What the commands of the bar are made of.
 * @param prefix The one of the publisher of the solution.
 */
export function withCommandChanged(
    ribbon: OwnRibbon,
    button: ButtonName,
    { known, prefix, surroundings }: { known: Record<string, XmlElement>; prefix: string; surroundings: Surroundings },
    change: (ribbon: OwnRibbon) => OwnRibbon,
): OwnRibbon {
    const from = withOwnCommand(ribbon, button, known, prefix, surroundings);
    const changed = change(from);
    return changesBetween(from, changed).length ? changed : ribbon;
}

/**
 * Changes the command of a button. Where others run it too, they keep it, and this button gets one of its own. A command that is
 * not part of this ribbon stays as it is, because nobody knows what it is made of.
 */
function changeCommand(ribbon: OwnRibbon, button: ButtonName, surroundings: Surroundings, change: (command: XmlElement) => XmlElement): OwnRibbon {
    const command = commandOf(ribbon, button, surroundings);
    if (!command || JSON.stringify(change(command.xml)) === JSON.stringify(command.xml)) return ribbon;
    if (!command.isShared) return mapParts(ribbon, ({ xml }) => (xml === command.xml ? change(xml) : xml));
    const id = newId(ribbon, `${button.id.replace(/\.Button$/, "")}.Command`, surroundings);
    const own = change({ ...command.xml, attributes: { ...command.xml.attributes, Id: id } });
    const pointed = withAttribute(ribbon, button, "Command", id);
    return { ...pointed, parts: [...pointed.parts, { id, xml: own }] };
}

/** Changes what one of the three lists of a command holds. */
const changeList = (command: XmlElement, list: string, change: (entries: XmlElement[]) => XmlElement[]): XmlElement => ({
    ...command,
    children: command.children.map((child) => (child.kind === "element" && child.name === list ? { ...child, children: change(elementsOf(child)) } : child)),
});

export interface FunctionCall {
    library: string;
    functionName: string;
    /** Left out, the function gets what the one in its place got. */
    parameters?: Parameter[];
}

/** What the user can let a click do. */
export type NewAction = ({ kind: "javascript" } & FunctionCall) | { kind: "url"; address: string };

/** An address the app can open: a page of the web, or one of the environment that begins with "/". Null for anything else. */
export function addressIn(text: string): string | null {
    const address = text.trim();
    return /^(https?:\/\/[^\s\p{C}/]|\/(?![/\\]))[^\s\p{C}]*$/iu.test(address) ? address : null;
}

export const isModern = (ribbon: OwnRibbon, button: ButtonName): boolean => ribbon.parts.some((part) => isActionOf(button)(part) && isModernPart(part));

const changeActions = (ribbon: OwnRibbon, button: ButtonName, surroundings: Surroundings, change: (actions: XmlElement[]) => XmlElement[]): OwnRibbon =>
    changeCommand(ribbon, button, surroundings, (command) => changeList(command, "Actions", change));

function actionFor(action: NewAction, before: XmlElement | undefined): XmlElement {
    if (action.kind === "url") {
        const old = before?.name === "Url" ? before : element("Url", {});
        return { ...old, attributes: { ...old.attributes, Address: action.address } };
    }
    const { library, functionName, parameters } = action;
    const says = { Library: libraryReference(library), FunctionName: functionName };
    const old = before?.name === "JavaScriptFunction" ? before : null;
    const call = { ...element("JavaScriptFunction", says), children: old?.children ?? [] };
    if (parameters) return withParameters(call, parameters);
    // What the tool cannot read stays until the user says what the function gets.
    const unread = old?.attributes[PARAMETERS];
    return unread === undefined ? call : { ...call, attributes: { ...says, [PARAMETERS]: unread } };
}

/** Changes what a click does at one place, or adds something behind the last. A modern command can only call one function. */
export const setAction = (ribbon: OwnRibbon, button: ButtonName, place: number, action: NewAction, surroundings: Surroundings): OwnRibbon =>
    isModern(ribbon, button) && (place > 0 || action.kind !== "javascript")
        ? ribbon
        : changeActions(ribbon, button, surroundings, (actions) => [
              ...actions.slice(0, place),
              actionFor(action, actions[place]),
              ...actions.slice(place + 1),
          ]);

export const removeAction = (ribbon: OwnRibbon, button: ButtonName, place: number, surroundings: Surroundings): OwnRibbon =>
    changeActions(ribbon, button, surroundings, (actions) => actions.filter((_, index) => index !== place));

/** Lets an action change places with the one before it. */
export const moveActionUp = (ribbon: OwnRibbon, button: ButtonName, place: number, surroundings: Surroundings): OwnRibbon =>
    changeActions(ribbon, button, surroundings, (actions) => [
        ...actions.slice(0, Math.max(place - 1, 0)),
        ...actions.slice(place, place + 1),
        ...actions.slice(Math.max(place - 1, 0), place),
        ...actions.slice(place + 1),
    ]);

export const RULES = {
    display: { list: "DisplayRules", rule: "DisplayRule", what: "displayRule" },
    enable: { list: "EnableRules", rule: "EnableRule", what: "enableRule" },
} as const;
export type ConditionName = Pick<Condition, "type" | "id">;

/** Changes the rules of one type that a button names. */
const changeRules = (
    ribbon: OwnRibbon,
    button: ButtonName,
    type: Condition["type"],
    surroundings: Surroundings,
    change: (rules: XmlElement[]) => XmlElement[],
): OwnRibbon => changeCommand(ribbon, button, surroundings, (command) => changeList(command, RULES[type].list, change));

/** Whether a formula decides alone about a button. Rules beside it would not count. */
export const goesByFormula = (command: XmlElement): boolean =>
    elementsOf(command).some(({ name, children }) => name !== "Actions" && children.some((rule) => rule.kind === "element" && rule.name === FORMULA));

/** Lets a button go by a rule of its own kind. */
export const nameCondition = (ribbon: OwnRibbon, button: ButtonName, { type, id }: ConditionName, surroundings: Surroundings): OwnRibbon =>
    changeRules(ribbon, button, type, surroundings, (rules) =>
        rules.some(({ attributes }) => attributes.Id === id) ? rules : [...rules, element(RULES[type].rule, { Id: id })],
    );

/** Lets a command go by another rule instead of one. A rule of another type stands last there. */
export function swapRule(command: XmlElement, from: ConditionName, to: ConditionName): XmlElement {
    const { list, rule } = RULES[to.type];
    const isIt = ({ attributes }: XmlElement) => attributes.Id === from.id;
    const named = element(rule, { Id: to.id });
    if (from.type === to.type) return changeList(command, list, (rules) => rules.map((each) => (isIt(each) ? named : each)));
    const { list: before } = RULES[from.type];
    const isThere = command.children.some((child) => child.kind === "element" && child.name === before && elementsOf(child).some(isIt));
    if (!isThere) return command;
    const without = changeList(command, before, (rules) => rules.filter((each) => !isIt(each)));
    return changeList(without, list, (rules) => [...rules, named]);
}
export const swapCondition = (ribbon: OwnRibbon, button: ButtonName, from: ConditionName, to: ConditionName, surroundings: Surroundings): OwnRibbon =>
    changeCommand(ribbon, button, surroundings, (command) => swapRule(command, from, to));

/** Takes a condition away from a button. What it asks for is deleted when nothing else needs it. */
export function removeCondition(ribbon: OwnRibbon, button: ButtonName, { type, id }: ConditionName, surroundings: Surroundings): OwnRibbon {
    const without = changeRules(ribbon, button, type, surroundings, (rules) => rules.filter(({ attributes }) => attributes.Id !== id));
    return withoutUnused(without, [{ what: RULES[type].what, id }], surroundings);
}
