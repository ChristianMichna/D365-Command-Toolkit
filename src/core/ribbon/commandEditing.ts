/** What a click on a button does and when the button appears. Both belong to its command. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { libraryReference, type Condition } from "./conditions";
import { sameBar, type BarLocation } from "./location";
import { ownButtons } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";
import { withParameters, type Parameter } from "./parameters";
import { commandsOf, referenceKey } from "./references";
import { attributesOf, isFree, mapParts, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

export const element = (name: string, attributes: Record<string, string>, children: XmlElement[] = []): XmlElement => ({
    kind: "element",
    name,
    attributes,
    children,
});

/** Where new buttons go: into the group of the most common buttons. Every table has it. */
const LISTS: Record<BarLocation, (table: string) => string> = {
    form: (table) => `Mscrm.Form.${table}.MainTab.Save.Controls`,
    view: (table) => `Mscrm.HomepageGrid.${table}.MainTab.Management.Controls`,
    subgrid: (table) => `Mscrm.SubGrid.${table}.MainTab.Management.Controls`,
};
/** A number behind most buttons of Microsoft and all own ones. */
const nextNumber = (ribbon: OwnRibbon, location: BarLocation) =>
    Math.max(90, ...ownButtons(ribbon).flatMap((button) => (sameBar(button.location, location) ? [button.sequence ?? 0] : []))) + 10;

export interface NewButton {
    kind: "button" | "menu";
    location: BarLocation;
    prefix: string;
    label: string;
}

/**
 * Adds a button with a command that does nothing yet, or a menu without entries.
 * @param published Its ids are taken too: the same one again would look like the old button with changes.
 */
export function addButton(
    ribbon: OwnRibbon,
    published: OwnRibbon,
    { kind, location, prefix, label }: NewButton,
    surroundings: Surroundings,
): { ribbon: OwnRibbon; button: ButtonName } {
    const start = [prefix, ribbon.table, kind === "menu" ? "Menu" : "Button"].filter(Boolean).join(".");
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
    const added = [
        { id: action, xml: element("CustomAction", place, [element("CommandUIDefinition", {}, [control])]) },
        { id: command, xml: element("CommandDefinition", { Id: command }, [element("EnableRules", {}), element("DisplayRules", {}), element("Actions", {})]) },
    ];
    return { ribbon: { ...ribbon, parts: [...ribbon.parts, ...added] }, button: { id: button, action } };
}

/** The command of a button, and whether others run it too. Null for one that is not part of this ribbon. */
export function commandOf(ribbon: OwnRibbon, button: ButtonName, surroundings: Surroundings) {
    const name = attributesOf(ribbon, button).Command?.toLowerCase();
    const command = ribbon.parts.find(({ id, xml }) => xml.name === "CommandDefinition" && id.toLowerCase() === name);
    if (!command) return null;
    const runs = ribbon.parts.flatMap(({ xml }) => withDescendants(xml)).flatMap(commandsOf);
    const isShared = runs.filter((each) => each.toLowerCase() === name).length > 1 || surroundings.has(referenceKey({ what: "command", id: command.id }));
    return { ...command, isShared };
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
    /** Left out, the function gets what the one before got. */
    parameters?: Parameter[];
}

/** Lets a click call a function. It takes the place of the function the button called before. */
export function setFunction(ribbon: OwnRibbon, button: ButtonName, { library, functionName, parameters }: FunctionCall, surroundings: Surroundings): OwnRibbon {
    return changeCommand(ribbon, button, surroundings, (command) =>
        changeList(command, "Actions", (actions) => {
            const before = actions.find(({ name }) => name === "JavaScriptFunction");
            const says = { Library: libraryReference(library), FunctionName: functionName };
            const same = { ...element("JavaScriptFunction", says), children: before?.children ?? [] };
            const call = parameters ? withParameters(same, parameters) : same;
            return before ? actions.map((action) => (action === before ? call : action)) : [...actions, call];
        }),
    );
}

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

export const addCondition = (ribbon: OwnRibbon, button: ButtonName, { type, id }: ConditionName, surroundings: Surroundings): OwnRibbon =>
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
