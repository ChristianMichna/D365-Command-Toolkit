/** The changes of a draft in the words of the user. */
import type { ButtonFact, ChangeGroup } from "../core/ribbon/changeGroups";
import type { OwnButton } from "../core/ribbon/ownButtons";
import type { PartName } from "../core/ribbon/ribbonChanges";
import type { Messages } from "./i18n";
import { conditionText, shortFunction } from "./ribbonText";

function factText(fact: ButtonFact, m: Messages): string {
    switch (fact.kind) {
        case "added":
        case "deleted":
        case "moved":
        case "icon":
        case "entryOrder":
            return m.changes[fact.kind];
        case "text":
            return m.changes.text(
                fact.language === null ? m.details.texts[fact.attribute] : m.details.inLanguage(m.details.texts[fact.attribute], fact.language),
                fact.before,
                fact.after,
            );
        case "conditionAdded":
        case "conditionRemoved":
        case "conditionChanged":
            return m.changes[fact.kind](conditionText(fact.condition, m).text);
        case "function": {
            const names = fact.actions.map((action) =>
                action.kind === "javascript" ? shortFunction(action.functionName) : action.kind === "url" ? action.address : action.name,
            );
            return names.length ? m.changes.calls(names.join(", ")) : m.chain.noAction;
        }
    }
}

/** A group as a title and what has happened. The facts about entries of a menu name the entry. */
export function groupText({ button, facts, changes }: ChangeGroup, m: Messages): { title: string; facts: string[] } {
    const [first] = changes;
    if (!button) {
        const { kind = "", id = "" } = first?.part ?? {};
        const fact = !first?.before ? m.changes.added : !first.after ? m.changes.deleted : m.changes.changed;
        return { title: `${m.list.kinds[kind] ?? kind}: ${id}`, facts: [fact] };
    }
    const texts = facts.map((fact) => (fact.button.id === button.id ? factText(fact, m) : `${fact.button.label}: ${factText(fact, m)}`));
    return { title: button.label, facts: texts.length ? texts : [m.changes.onlyInXml] };
}

/** What becomes of a button when these changes go out: it returns, it goes, or it only changes. The facts tell the rest. */
export function effectText(group: ChangeGroup, m: Messages): { effect: "returns" | "goes" | "changes"; title: string; facts: string[] } {
    const { button, facts, changes } = group;
    const { title, facts: texts } = groupText(group, m);
    const isWhole = (kind: "added" | "deleted") => (fact: ButtonFact) => fact.button.id === button?.id && fact.kind === kind;
    const isNew = button ? facts.some(isWhole("added")) : changes.every(({ before }) => !before);
    const isGone = button ? facts.some(isWhole("deleted")) : changes.every(({ after }) => !after);
    const others = button ? texts.filter((_, index) => facts[index] && !isWhole("added")(facts[index]) && !isWhole("deleted")(facts[index])) : [];
    // Gone in one bar and new in another one.
    if (isNew && isGone) return { effect: "changes", title, facts: [m.changes.moved, ...others] };
    if (isNew || isGone) return { effect: isNew ? "returns" : "goes", title, facts: others };
    return { effect: "changes", title, facts: texts };
}

/** Names a part by the button it belongs to, as far as one is known. */
export function partText({ kind, id }: PartName, buttons: OwnButton[]): string {
    const owner = buttons.find((button) => button.id === id || button.action === id || (kind === "CommandDefinition" && button.command === id));
    return owner ? `${owner.label} (${kind})` : `${id} (${kind})`;
}
