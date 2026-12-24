/** An own button as a chain: the button, what must hold for it to appear, and what a click does. */
import { elementsOf, type XmlElement } from "../xml/xml";
import { everyControl, type AppBar } from "./appBar";
import { checksOfXml, conditionKey, plainLibrary, unknownRule, type Condition } from "./conditions";
import { ownButtons, type OwnButton } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";

export type Action = { kind: "javascript"; library: string; functionName: string } | { kind: "url"; address: string } | { kind: "other"; name: string };

export interface Chain {
    button: OwnButton;
    /** The button runs a command this ribbon does not define. */
    foreignCommand: boolean;
    /** False while the ribbon only names a command or a rule. The bar brings what Microsoft's mean. */
    explained: boolean;
    /** `usedBy` holds the ids of the other own buttons with the same condition. */
    conditions: Array<Condition & { usedBy: string[] }>;
    actions: Action[];
}

interface OwnCommand {
    conditions: Condition[];
    actions: Action[];
}

function actionOf({ name, attributes }: XmlElement): Action {
    if (name === "JavaScriptFunction")
        return { kind: "javascript", library: plainLibrary(attributes.Library ?? ""), functionName: attributes.FunctionName ?? "" };
    if (name === "Url") return { kind: "url", address: attributes.Address ?? "" };
    return { kind: "other", name };
}

/** The commands a ribbon defines, by id. Rules it only names, such as Microsoft's, come from `known`. */
export function ownCommands(ribbon: OwnRibbon, known = new Map<string, Condition>()): Map<string, OwnCommand> {
    const rules = new Map<string, Condition>();
    for (const { id, xml } of ribbon.parts) {
        const type = xml.name === "DisplayRule" ? "display" : xml.name === "EnableRule" ? "enable" : null;
        if (type) rules.set(conditionKey({ type, id }), { type, id, checks: checksOfXml(xml) });
    }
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
            const conditions = (type: Condition["type"], name: string) => inside(name).map((rule) => conditionOf(type, rule.attributes.Id ?? ""));
            return [
                id,
                { conditions: [...conditions("display", "DisplayRules"), ...conditions("enable", "EnableRules")], actions: inside("Actions").map(actionOf) },
            ];
        }),
    );
}

/** The own buttons with their chains. The bar explains what comes from Microsoft; without it, those rules are only named. */
export function ownChains(ribbon: OwnRibbon, bar: AppBar | null): Chain[] {
    const controls = bar ? everyControl(bar) : [];
    const known = new Map(controls.flatMap((control) => control.conditions).map((condition) => [conditionKey(condition), condition]));
    const commands = ownCommands(ribbon, known);

    const chains = ownButtons(ribbon).map((button) => {
        const own = commands.get(button.command ?? "");
        const foreignCommand = button.command !== null && !own;
        const command = own ?? controls.find((control) => control.command === button.command);
        const conditions = command?.conditions ?? [];
        const onlyNamed = conditions.some((condition) => condition.checks.some((check) => check.kind === "unexplained"));
        const explained = !onlyNamed && (!foreignCommand || command !== undefined);
        return { button, foreignCommand, explained, conditions, actions: own?.actions ?? [] };
    });
    const users = (condition: Condition) =>
        chains.filter((chain) => chain.conditions.some((other) => conditionKey(other) === conditionKey(condition))).map((chain) => chain.button.id);
    return chains.map((chain) => ({
        ...chain,
        conditions: chain.conditions.map((condition) => ({ ...condition, usedBy: users(condition).filter((id) => id !== chain.button.id) })),
    }));
}
