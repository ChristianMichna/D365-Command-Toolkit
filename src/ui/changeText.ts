/** The changes of a draft in the words of the user. */
import type { ButtonFact, ChangeGroup } from "../core/ribbon/changeGroups";
import { isReference } from "../core/ribbon/editing";
import type { OwnButton } from "../core/ribbon/ownButtons";
import { isModernGroup } from "../core/ribbon/location";
import { placeOf } from "../core/ribbon/references";
import { TRANSLATION } from "../core/ribbon/modernProof";
import type { PartName } from "../core/ribbon/ribbonChanges";
import type { Messages } from "./i18n";
import { restyledBy } from "../core/ribbon/restyling";
import { languageName } from "./languageName";
import { conditionText, parametersText, shortFunction, shortId } from "./ribbonText";

function factText(fact: ButtonFact, m: Messages): string {
    switch (fact.kind) {
        case "added": {
            const { modern, list } = fact.button;
            if (modern?.app) return m.changes.addedInApp(modern.app);
            // An entry shows where its menu does, which may belong to somebody else.
            return modern && isModernGroup(list ?? "") ? m.changes.addedInEveryApp : m.changes.added;
        }
        case "app":
            return fact.button.modern?.app ? m.changes.onlyInApp(fact.button.modern.app) : m.changes.inEveryApp;
        case "deleted":
        case "moved":
        case "version":
        case "command":
        case "icon":
        case "entryOrder":
        case "hidden":
        case "original":
            return m.changes[fact.kind];
        case "text": {
            const names = fact.attributes.map((attribute) => m.details.texts[attribute]).join(", ");
            return m.changes.text(fact.language === null ? names : m.details.inLanguage(names, languageName(fact.language, m.locale)), fact.before, fact.after);
        }
        case "conditionAdded":
        case "conditionRemoved":
        case "conditionChanged":
            return m.changes[fact.kind](conditionText(fact.condition, m).text);
        case "function": {
            const names = fact.actions.map((action) =>
                action.kind === "javascript"
                    ? `${shortFunction(action.functionName)}(${parametersText(action.parameters, fact.button.location, m.parameters)})`
                    : action.kind === "url"
                      ? action.address
                      : action.kind === "formula"
                        ? m.details.formula
                        : action.name,
            );
            return names.length ? m.changes.calls(names.join(", ")) : m.chain.noAction;
        }
    }
}

/** The place a group is about that only hides one or shows it again. */
function hiddenBy({ button, changes: [change] }: ChangeGroup): string | null {
    const xml = change?.after ?? change?.before;
    return !button && xml?.name === "HideCustomAction" ? placeOf(xml) : null;
}

/** The button of Microsoft a group is about that only gives it another icon, or takes that back. */
function restyledIn({ button, changes: [change] }: ChangeGroup): string | null {
    const xml = change?.after ?? change?.before;
    return !button && xml ? restyledBy(xml) : null;
}

/** Only the bar knows how a text of Microsoft reads. */
const nameOf = ({ id, label }: OwnButton) => (isReference(label) ? shortId(id) : label);

/** A group as a title and what has happened. The facts about entries of a menu name the entry. */
export function groupText(group: ChangeGroup, m: Messages): { title: string; facts: string[] } {
    const { button, facts, changes } = group;
    const [first] = changes;
    if (!button) {
        const { kind = "", id = "" } = first?.part ?? {};
        const place = hiddenBy(group);
        if (place !== null) return { title: shortId(place), facts: [first?.after ? m.changes.hidden : m.changes.shownAgain] };
        const restyled = restyledIn(group);
        if (restyled !== null) return { title: shortId(restyled), facts: [first?.after ? m.changes.icon : m.changes.originalIcon] };
        const fact = !first?.before ? m.changes.added : !first.after ? m.changes.deleted : m.changes.changed;
        return { title: `${m.list.kinds[kind] ?? kind}: ${id}`, facts: [fact] };
    }
    const texts = facts.map((fact) => (fact.button.id === button.id ? factText(fact, m) : `${nameOf(fact.button)}: ${factText(fact, m)}`));
    return { title: nameOf(button), facts: texts.length ? texts : [m.changes.onlyInXml] };
}

/** What becomes of a button when these changes go out: it returns, it goes, or it only changes. The facts tell the rest. */
export function effectText(group: ChangeGroup, m: Messages): { effect: "returns" | "goes" | "changes"; title: string; facts: string[] } {
    const { button, facts, changes } = group;
    const { title, facts: texts } = groupText(group, m);
    // With the part that hides a button, the button itself comes or goes the other way round.
    if (hiddenBy(group) !== null) return { effect: changes.every(({ after }) => after) ? "goes" : "returns", title, facts: texts };
    if (restyledIn(group) !== null) return { effect: "changes", title, facts: texts };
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
    if (owner && kind === TRANSLATION) return nameOf(owner);
    return owner ? `${nameOf(owner)} (${kind})` : `${id} (${kind})`;
}
