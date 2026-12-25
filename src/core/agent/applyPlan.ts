/** Makes a ribbon out of a plan, with the same steps the window takes for the user. */
import { messageOf } from "../errors";
import { elementsOf } from "../xml/xml";
import { everyControl, type AppBar, type BarControl } from "../ribbon/appBar";
import { withIcon } from "../ribbon/buttonIcons";
import {
    addButton,
    addCondition,
    commandOf,
    removeAction,
    removeCondition,
    RULES,
    setAction,
    type ConditionName,
    type NewButton,
} from "../ribbon/commandEditing";
import { alternativesIn, changeCondition, demandIn, makeCondition, typeFor, type Demand } from "../ribbon/conditionEditing";
import { draftBar } from "../ribbon/draftBar";
import { setText, textsOf, type TextAttribute } from "../ribbon/editing";
import { hiddenPlaces, hide, showAgain } from "../ribbon/hiding";
import { sameBar, type BarLocation } from "../ribbon/location";
import { ownButtons, type OwnButton } from "../ribbon/ownButtons";
import { RULE_TYPES } from "../ribbon/ownChains";
import type { OwnRibbon } from "../ribbon/ownRibbon";
import { deleteButton, moveButton, type Place } from "../ribbon/placing";
import { referenceKey } from "../ribbon/references";
import { isRestyledIn } from "../ribbon/restyling";
import { changesBetween } from "../ribbon/ribbonChanges";
import type { ButtonName } from "../ribbon/ribbonEdits";
import type { Surroundings } from "../ribbon/surroundings";
import type { PlannedChange, PlannedPlace } from "./planLanguage";

/** What a plan is made for. */
export interface PlanBase {
    published: OwnRibbon;
    location: BarLocation;
    bar: AppBar | null;
    /** Why there is no bar. */
    barProblem: string | null;
    /** The one of the publisher of the solution. */
    prefix: string;
    surroundings: Surroundings;
    /** The languages of the environment. Only a plan that names a language needs them. */
    languages: string[];
}

export interface PlanStep {
    /** The ribbon after this change, or as it was before when the change does not work. */
    ribbon: OwnRibbon;
    problem: string | null;
}

const TEXTS: Record<"label" | "tooltipTitle" | "tooltip", TextAttribute> = {
    label: "LabelText",
    tooltipTitle: "ToolTipTitle",
    tooltip: "ToolTipDescription",
};

/**
 * Makes the changes one after the other. One that does not work is left out, and the others go on without it.
 * @param planned A text is what is wrong with a change that cannot be made.
 * @returns The steps, one for each change, and the ids of the new buttons by the names the plan gives them.
 */
export function applyPlan(base: PlanBase, planned: Array<PlannedChange | string>): { steps: PlanStep[]; newButtons: Record<string, string> } {
    const { published, location, bar, barProblem, prefix, surroundings, languages } = base;
    const newButtons = new Map<string, string>();
    /** The names of buttons that could not be added, each with the number of its change. */
    const failed = new Map<string, number>();

    const barWith = (draft: OwnRibbon) => bar && draftBar(bar, published, draft);
    function ownIn(draft: OwnRibbon): OwnButton[] {
        const isRestyled = isRestyledIn(draft);
        return ownButtons(draft).filter((button) => sameBar(button.location, location) && !isRestyled(button));
    }

    /** The own button of this name, or null for one of Microsoft or an installed solution. */
    function findOwn(draft: OwnRibbon, name: string): { own: OwnButton } | { own: null; control: BarControl } {
        if (failed.has(name)) throw new Error(`There is no button "${name}", because change ${failed.get(name)} does not work.`);
        const id = newButtons.get(name) ?? name;
        const [own, ...others] = ownIn(draft).filter((button) => button.id === id);
        if (others.length) throw new Error(`There is more than one button "${id}" in this bar.`);
        if (own) return { own };
        const shown = barWith(draft);
        const control = shown && everyControl(shown).find((each) => each.id === id);
        if (control) return { own: null, control };
        throw new Error(`There is no button "${id}" in this bar${barProblem ? `, as far as is known: the app did not tell its bar (${barProblem})` : ""}.`);
    }

    function own(draft: OwnRibbon, name: string): OwnButton {
        const found = findOwn(draft, name);
        if (found.own) return found.own;
        throw new Error(`"${name}" belongs to Microsoft or an installed solution. It can only be hidden or get another icon.`);
    }

    function placeIn(draft: OwnRibbon, place: PlannedPlace): Place {
        const name = "into" in place ? place.into : "before" in place ? place.before : place.after;
        const found = findOwn(draft, name);
        if (!("into" in place)) return { beside: (found.own ?? found.control).id, side: "before" in place ? "before" : "after" };
        const lists = found.own ? found.own.menu : (found.control.menu?.map(({ id }) => id) ?? null);
        if (!lists) throw new Error(`"${name}" is not a menu.`);
        const list = lists.at(-1);
        if (list === undefined) throw new Error(`The app fills the menu "${name}" itself, so nothing can be put into it.`);
        return { into: list };
    }

    function move(draft: OwnRibbon, button: ButtonName, planned: PlannedPlace): OwnRibbon {
        const place = placeIn(draft, planned);
        const moved = moveButton(draft, barWith(draft), button, place, surroundings);
        if (moved === draft)
            throw new Error(
                bar ? "It cannot stand there, or it does already." : `The places in the bar are not known: the app did not tell its bar (${barProblem}).`,
            );
        const all = ownIn(moved);
        const { canBeEntry, list } = all.find(({ id }) => id === button.id) ?? {};
        const shown = barWith(moved);
        const menus = [...all.flatMap(({ menu }) => menu ?? []), ...(shown ? everyControl(shown) : []).flatMap(({ menu }) => menu?.map(({ id }) => id) ?? [])];
        if (!canBeEntry && menus.some((id) => id === list)) throw new Error("Only plain buttons and menus can stand in a menu.");
        return moved;
    }

    function add(draft: OwnRibbon, { name, label, menu, place }: Extract<PlannedChange, { do: "addButton" }>): OwnRibbon {
        const shown = barWith(draft);
        const isTaken = [...ownIn(draft), ...(shown ? everyControl(shown) : [])].some(({ id }) => id === name);
        if (isTaken || newButtons.has(name)) throw new Error(`There is a button "${name}" already. Choose another name.`);
        const wanted: NewButton = { kind: menu ? "menu" : "button", location, prefix, label };
        const { ribbon, button } = addButton(draft, published, wanted, surroundings);
        const placed = place ? move(ribbon, button, place) : ribbon;
        newButtons.set(name, button.id);
        failed.delete(name);
        return placed;
    }

    /** An own button whose command can change, with that command. */
    function commanded(draft: OwnRibbon, name: string) {
        const button = own(draft, name);
        const command = commandOf(draft, button, surroundings);
        if (command) return { button, command: command.xml };
        throw new Error(
            `"${button.id}" runs a command of Microsoft, an installed solution or the ribbon for all tables, or one that is missing. A plan can only change commands of this ribbon.`,
        );
    }
    const entriesOf = (command: ReturnType<typeof commanded>["command"], list: string) =>
        elementsOf(command)
            .filter(({ name }) => name === list)
            .flatMap(elementsOf);

    function actionAt(draft: OwnRibbon, name: string, at: number): OwnButton {
        const { button, command } = commanded(draft, name);
        if (at >= entriesOf(command, "Actions").length) throw new Error(`A click on this button does nothing at place ${at}.`);
        return button;
    }

    function conditionAt(draft: OwnRibbon, name: string, { type, id }: ConditionName): OwnButton {
        const { button, command } = commanded(draft, name);
        const has = entriesOf(command, RULES[type].list).some(({ attributes }) => attributes.Id === id);
        if (!has) throw new Error(`This button has no ${type} condition "${id}".`);
        return button;
    }

    const isThere = (draft: OwnRibbon, { type, id }: ConditionName) =>
        surroundings.has(referenceKey({ what: RULES[type].what, id })) || draft.parts.some((part) => RULE_TYPES[part.xml.name] === type && part.id === id);

    function checkDemand(demand: Demand) {
        if (!typeFor(alternativesIn(demand).map(({ kind }) => kind)))
            throw new Error("One condition cannot ask for all of this. Use several, all of them must hold.");
    }

    function condition(draft: OwnRibbon, change: Extract<PlannedChange, { do: "addCondition" }>): OwnRibbon {
        const { button } = commanded(draft, change.button);
        const wanted = change.condition;
        if ("id" in wanted) {
            if (!isThere(draft, wanted)) throw new Error(`There is no ${wanted.type} condition "${wanted.id}".`);
            return addCondition(draft, button, wanted, surroundings);
        }
        checkDemand(wanted);
        return makeCondition(draft, button, wanted, prefix, surroundings)?.ribbon ?? draft;
    }

    function otherCondition(draft: OwnRibbon, { button: name, condition, to, forAll }: Extract<PlannedChange, { do: "changeCondition" }>): OwnRibbon {
        const button = conditionAt(draft, name, condition);
        const now = demandIn(draft, condition);
        const instead = "Take it away from this button and add a new one instead.";
        if (!now) throw new Error(`The condition "${condition.id}" cannot be changed. ${instead}`);
        if (alternativesIn(to).length < alternativesIn(now).length) throw new Error(`This leaves out some of what is enough for "${condition.id}". ${instead}`);
        checkDemand(to);
        return changeCondition(draft, button, to, { name: condition, forAll }, prefix, surroundings)?.ribbon ?? draft;
    }

    function apply(draft: OwnRibbon, change: PlannedChange): OwnRibbon {
        switch (change.do) {
            case "addButton":
                return add(draft, change);
            case "moveButton":
                return move(draft, own(draft, change.button), change.place);
            case "deleteButton":
                return deleteButton(draft, own(draft, change.button), surroundings);
            case "setText": {
                if (change.text === "label" && !change.value) throw new Error("The label must not be empty.");
                const button = own(draft, change.button);
                const attribute = TEXTS[change.text];
                const wanted = change.language === null ? textsOf(draft, button, attribute).map(({ language }) => language) : [change.language];
                return wanted.reduce((texts, language) => setText(texts, button, { attribute, language }, change.value, surroundings, languages), draft);
            }
            case "setIcon": {
                const found = findOwn(draft, change.button);
                const owner = found.own ?? { id: found.control.id, action: null, ...(found.control.written && { written: found.control.written }) };
                return withIcon(draft, published, owner, change.icon, prefix, surroundings);
            }
            case "hide": {
                if (hiddenPlaces(draft).has(change.button)) return draft;
                const found = findOwn(draft, change.button);
                if (found.own) throw new Error(`"${change.button}" is an own button. Use deleteButton.`);
                return hide(draft, published, found.control.id, prefix, surroundings);
            }
            case "showAgain":
                if (!hiddenPlaces(draft).has(change.button)) throw new Error(`This ribbon does not hide "${change.button}".`);
                return showAgain(draft, change.button);
            case "setAction": {
                const { at, action, button } = change;
                const parameters = action.kind === "javascript" ? action.parameters : null;
                const wanted = action.kind === "url" ? action : { ...action, parameters: parameters ?? undefined };
                if (at !== null) return setAction(draft, actionAt(draft, button, at), at, wanted, surroundings);
                const { button: found, command } = commanded(draft, button);
                return setAction(draft, found, entriesOf(command, "Actions").length, wanted, surroundings);
            }
            case "removeAction":
                return removeAction(draft, actionAt(draft, change.button, change.at), change.at, surroundings);
            case "addCondition":
                return condition(draft, change);
            case "changeCondition":
                return otherCondition(draft, change);
            case "removeCondition":
                return removeCondition(draft, conditionAt(draft, change.button, change.condition), change.condition, surroundings);
        }
    }

    const steps: PlanStep[] = [];
    let ribbon = published;
    for (const [index, change] of planned.entries()) {
        let problem = typeof change === "string" ? change : null;
        if (typeof change !== "string") {
            try {
                const next = apply(ribbon, change);
                if (!changesBetween(ribbon, next).length) throw new Error("This changes nothing.");
                ribbon = next;
            } catch (error) {
                problem = messageOf(error);
                if (change.do === "addButton" && !newButtons.has(change.name)) failed.set(change.name, index);
            }
        }
        steps.push({ ribbon, problem });
    }
    return { steps, newButtons: Object.fromEntries(newButtons) };
}
