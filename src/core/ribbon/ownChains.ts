/** An own button as a chain: the button, what must hold for it to appear, and what a click does. */
import { elementsOf, type XmlElement } from "../xml/xml";
import { everyPlace, type AppBar, type BarControl } from "./appBar";
import { checksOfXml, conditionKey, webResourceName, unknownRule, type Condition } from "./conditions";
import { entriesOf, ownButtons, type OwnButton } from "./ownButtons";
import { sameBar } from "./location";
import { PARAMETERS } from "./modernParts";
import type { OwnRibbon } from "./ownRibbon";
import { parametersOf, type Parameter } from "./parameters";
import { isRestyledIn } from "./restyling";

export type Action =
    | {
          kind: "javascript";
          library: string;
          functionName: string;
          parameters: Parameter[];
          /** What a modern command says instead of the parameters when the tool cannot read it. */
          unread?: string;
      }
    | { kind: "url"; address: string }
    | { kind: "formula" }
    | { kind: "other"; name: string };

export interface Chain {
    button: OwnButton;
    /** The button runs a command this ribbon does not define. */
    foreignCommand: boolean;
    /** Nobody knows what the command is made of: neither the ribbon defines it, nor does the app tell all of it. */
    unknownCommand: boolean;
    /** False while the ribbon only names a command or a rule. The bar brings what Microsoft's mean. */
    explained: boolean;
    /** `usedBy` holds the other own buttons with the same condition. */
    conditions: Array<Condition & { usedBy: OwnButton[] }>;
    actions: Action[];
    /** The menus of the bar around the button, the outermost first. */
    menus: BarControl[];
    /** The same button as the bar has it. Null when the bar does not have it, or is not there yet. */
    control: BarControl | null;
}

/** Stands in a modern command for a Power Fx formula, which the tool cannot read. No ribbon has this element. */
export const FORMULA = "Formula";
const byFormula: Condition = { type: "enable", id: FORMULA, checks: [{ kind: "formula", inverted: false }] };

interface OwnCommand {
    conditions: Condition[];
    actions: Action[];
}

function actionOf(action: XmlElement): Action {
    const { name, attributes } = action;
    if (name === "JavaScriptFunction") {
        const library = webResourceName(attributes.Library ?? "");
        const unread = attributes[PARAMETERS];
        return {
            kind: "javascript",
            library,
            functionName: attributes.FunctionName ?? "",
            parameters: parametersOf(action),
            ...(unread !== undefined && { unread }),
        };
    }
    if (name === FORMULA) return { kind: "formula" };
    if (name === "Url") return { kind: "url", address: attributes.Address ?? "" };
    return { kind: "other", name };
}

/** What a click does that runs a command. */
export const actionsOf = (command: XmlElement): Action[] =>
    elementsOf(command)
        .filter(({ name }) => name === "Actions")
        .flatMap(elementsOf)
        .map(actionOf);

/** The type of a condition by its element. */
export const RULE_TYPES: Record<string, Condition["type"]> = { DisplayRule: "display", EnableRule: "enable" };

/** The rules a ribbon defines, by `conditionKey`. */
function ownRules({ parts }: OwnRibbon): Map<string, Condition> {
    const rules = new Map<string, Condition>();
    for (const { id, xml } of parts) {
        const type = RULE_TYPES[xml.name];
        if (type) rules.set(conditionKey({ type, id }), { type, id, checks: checksOfXml(xml) });
    }
    return rules;
}

const byKey = (conditions: Condition[]) => new Map(conditions.map((condition) => [conditionKey(condition), condition]));

/** What must hold for buttons of Microsoft with an own ribbon: its commands and rules take the place of theirs. */
export function conditionsWith(ribbon: OwnRibbon, controls: BarControl[]): (control: BarControl) => Condition[] {
    const rules = ownRules(ribbon);
    const commands = ownCommands(ribbon, byKey(controls.flatMap((control) => control.conditions)));
    return ({ command, conditions }) =>
        commands.get(command ?? "")?.conditions ?? conditions.map((condition) => rules.get(conditionKey(condition)) ?? condition);
}

/** The commands a ribbon defines, by id. Rules it only names, such as Microsoft's, come from `known`. */
export function ownCommands(ribbon: OwnRibbon, known = new Map<string, Condition>()): Map<string, OwnCommand> {
    const rules = ownRules(ribbon);
    const conditionOf = (type: Condition["type"], id: string): Condition => {
        const key = conditionKey({ type, id });
        return rules.get(key) ?? known.get(key) ?? { type, id, checks: [unknownRule(id)] };
    };
    const commands = ribbon.parts.filter((part) => part.xml.name === "CommandDefinition");
    return new Map(
        commands.map(({ id, xml }) => {
            const inside = (name: string) =>
                elementsOf(xml)
                    .filter((element) => element.name === name)
                    .flatMap(elementsOf);
            const conditions = (type: Condition["type"], name: string) =>
                inside(name).map((rule) => (rule.name === FORMULA ? byFormula : conditionOf(type, rule.attributes.Id ?? "")));
            return [id, { conditions: [...conditions("display", "DisplayRules"), ...conditions("enable", "EnableRules")], actions: actionsOf(xml) }];
        }),
    );
}

const LAST = Number.MAX_SAFE_INTEGER;

/**
 * The buttons as they stand in the bar, each followed by the entries of its menu in the order of the app. Those the bar does not have come
 * by their numbers. The one of a modern command only counts in its group, so they come last.
 */
function inOrder(buttons: OwnButton[], placeInBar: (button: OwnButton) => number): OwnButton[] {
    const byPlace = (a: OwnButton, b: OwnButton) =>
        placeInBar(a) - placeInBar(b) ||
        Number(Boolean(a.modern)) - Number(Boolean(b.modern)) ||
        (a.sequence ?? LAST) - (b.sequence ?? LAST) ||
        a.id.localeCompare(b.id);
    const inBarOf = ({ location }: OwnButton) => buttons.filter((each) => sameBar(each.location, location));
    const withEntries = (button: OwnButton): OwnButton[] => [
        button,
        ...(button.menu ?? []).flatMap((list) => entriesOf(inBarOf(button), list)).flatMap(withEntries),
    ];
    const isEntry = (button: OwnButton) => inBarOf(button).some(({ menu }) => button.list !== null && menu?.includes(button.list));
    return buttons
        .filter((button) => !isEntry(button))
        .sort(byPlace)
        .flatMap(withEntries);
}

/**
 * The own buttons with their chains. A button of Microsoft that only has another icon is none of them. The bar explains what comes from
 * Microsoft; without it, those rules are only named.
 */
export function ownChains(ribbon: OwnRibbon, bar: AppBar | null): Chain[] {
    const places = bar ? everyPlace(bar) : [];
    const controls = places.map((place) => place.control);
    const commands = ownCommands(ribbon, byKey(controls.flatMap((control) => control.conditions)));

    // A button may sit in a group or menu of an installed solution, which only the bar knows.
    const placeOf = new Map(places.map((place) => [place.control.id, place]));
    const isRestyled = isRestyledIn(ribbon);
    const positions = new Map(controls.map(({ id }, index) => [id, index]));
    const own = ownButtons(ribbon, bar?.language).filter((button) => !isRestyled(button));
    // Another bar may have a button with the same id.
    const positionOf = ({ id, location }: OwnButton) => (sameBar(location, bar?.location ?? null) ? positions.get(id) : undefined) ?? LAST;
    const chains = inOrder(own, positionOf).map((stored) => {
        const place = placeOf.get(stored.id);
        const label = bar?.texts[stored.label] ?? stored.label;
        const button = { ...stored, label, location: stored.location ?? (place && bar ? bar.location : null) };
        const command = commands.get(button.command ?? "");
        // Dataverse keeps a button without a command, or with one nobody defines, out of the app. So only finding it there explains it.
        const found = command ?? (button.command === null ? place?.control : controls.find((control) => control.command === button.command));
        const foreign = command || button.command === null ? undefined : bar?.commands[button.command];
        const conditions = found?.conditions ?? [];
        const onlyNamed = conditions.some((condition) => condition.checks.some((check) => check.kind === "unexplained"));
        return {
            button,
            foreignCommand: button.command !== null && !command,
            unknownCommand: button.command !== null && !command && !foreign,
            explained: found !== undefined && !onlyNamed,
            conditions,
            actions: command?.actions ?? (foreign ? actionsOf(foreign) : []),
            menus: place?.menus ?? [],
            control: place?.control ?? null,
        };
    });
    const users = (condition: Condition) =>
        chains.filter((chain) => chain.conditions.some((other) => conditionKey(other) === conditionKey(condition))).map((chain) => chain.button);
    return chains.map((chain) => ({
        ...chain,
        conditions: chain.conditions.map((condition) => ({ ...condition, usedBy: users(condition).filter((button) => button !== chain.button) })),
    }));
}

/** The own menus around a button, the outermost first. The ribbon knows them also when the bar does not have them. */
export function ownMenusOf({ button }: Chain, chains: Chain[]): Chain[] {
    const menu = chains.find((each) => button.list !== null && each.button.menu?.includes(button.list));
    return menu ? [...ownMenusOf(menu, chains), menu] : [];
}

/** The changes no chain shows, such as hidden buttons and replaced commands of Microsoft. Labels are texts of other parts. */
export function otherChanges({ parts }: OwnRibbon, chains: Chain[]) {
    const commands = new Set(chains.map((chain) => chain.button.command));
    const conditions = new Set(chains.flatMap((chain) => chain.conditions).map(conditionKey));
    return parts.filter(({ id, xml }) => {
        const type = RULE_TYPES[xml.name];
        if (type) return !conditions.has(conditionKey({ type, id }));
        if (xml.name === "CommandDefinition") return !commands.has(id);
        if (xml.name === "CustomAction") return !chains.some((chain) => chain.button.action === id);
        return xml.name !== "LocLabel";
    });
}
