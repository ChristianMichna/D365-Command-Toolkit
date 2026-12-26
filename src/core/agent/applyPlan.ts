/** Makes a ribbon out of a plan, with the same steps the window takes for the user. */
import { elementsOf } from "../xml/xml";
import { everyControl, everyList, type AppBar, type BarControl } from "../ribbon/appBar";
import { withIcon } from "../ribbon/buttonIcons";
import {
    addButton,
    commandOf,
    goesByFormula,
    removeAction,
    removeCondition,
    RULES,
    setAction,
    withCommandChanged,
    type ConditionName,
    type NewButton,
} from "../ribbon/commandEditing";
import {
    addCondition,
    alternativesIn,
    changeCondition,
    demandIn,
    isOthersToo,
    makeCondition,
    typeFor,
    type Demand,
    type SingleDemand,
} from "../ribbon/conditionEditing";
import { replacesAnother, setText, textsOf, type TextAttribute } from "../ribbon/editing";
import { coveredPlaces, hiddenPlaces, hide } from "../ribbon/hiding";
import { belongsTo, locationOf } from "../ribbon/location";
import { entriesOf, type OwnButton } from "../ribbon/ownButtons";
import { FORMULA, RULE_TYPES } from "../ribbon/ownChains";
import type { OwnRibbon } from "../ribbon/ownRibbon";
import {
    isBound,
    moveAny,
    movableIn,
    ownVersions,
    shownAgain,
    takenOriginals,
    withoutOwnVersion,
    withOwnVersion,
    type Movable,
} from "../ribbon/movingOriginals";
import { deleteButton, isMenuOfModern, setApp, type Place } from "../ribbon/placing";
import type { Parameter } from "../ribbon/parameters";
import { referenceKey } from "../ribbon/references";
import { givenImage, type IconOwner } from "../ribbon/restyling";
import { changesBetween } from "../ribbon/ribbonChanges";
import type { Surroundings } from "../ribbon/surroundings";
import type { App } from "../apps";
import { PlanError, type PlannedChange, type PlannedPlace } from "./planLanguage";
import { barWith, gapsIn, ownIn, type PublishedBar } from "./shownBar";

/** What a plan is made for. */
export interface PlanBase extends PublishedBar {
    /** What the plan starts from: the published ribbon, or the draft of the user. */
    ribbon: OwnRibbon;
    /** The one of the publisher of the solution. */
    prefix: string;
    surroundings: Surroundings;
    /** The languages of the environment. Only a plan that names a language needs them. */
    languages: string[];
    /** The apps with the table. Only a plan that names one needs them. */
    apps: App[];
}

/** A change that cannot be made. */
export interface Unusable {
    problem: string;
    /** The name of the button it would have added. */
    adds: string | null;
}

interface PlanStep {
    /** The ribbon after this change, or as it was before when the change does not work. */
    ribbon: OwnRibbon;
    problem: string | null;
}

export interface PlanOutcome {
    /** One for each change. */
    steps: PlanStep[];
    /** The ids of the new buttons by the names the plan gives them. */
    newButtons: Record<string, string>;
    /** The bar as it would be, and what is not known about it. */
    bar: AppBar | null;
    barProblem: string | null;
}

const TEXTS: Record<"label" | "tooltipTitle" | "tooltip", TextAttribute> = {
    label: "LabelText",
    tooltipTitle: "ToolTipTitle",
    tooltip: "ToolTipDescription",
};

/**
 * Makes the changes one after the other. One that does not work is left out, and the others go on without it.
 */
export function applyPlan(base: PlanBase, planned: Array<PlannedChange | Unusable>): PlanOutcome {
    const { published, location, bar, barProblem, prefix, surroundings, languages, apps } = base;
    const newButtons = new Map<string, string>();
    /** The names of new buttons that are not there, and why. */
    const missing = new Map<string, string>();

    const barOf = (draft: OwnRibbon) => barWith(base, draft);
    const basis = { barOf, published, prefix, surroundings, originals: base.originals };
    const ownOf = (draft: OwnRibbon) => ownIn(draft, location);

    /** The own button of this name, or null for one of Microsoft or an installed solution. */
    function findOwn(draft: OwnRibbon, name: string): { own: OwnButton } | { own: null; control: BarControl } {
        const id = newButtons.get(name) ?? name;
        const [own, ...others] = ownOf(draft).filter((button) => button.id === id);
        if (others.length) throw new PlanError(`There is more than one button "${id}" in this bar.`);
        if (own) return { own };
        const shown = barOf(draft);
        const control = shown && everyControl(shown).find((each) => each.id === id);
        if (control) return { own: null, control };
        const reason = missing.get(name);
        if (reason) throw new PlanError(`There is no button "${name}", because ${reason}.`);
        const gaps = gapsIn(base, draft);
        throw new PlanError(`There is no button "${id}" in this bar${gaps ? `, as far as is known (${gaps})` : ""}.`);
    }

    /** The own ones are changed like any other button. */
    function checkClassic({ id, modern }: BarControl) {
        if (modern) throw new PlanError(`"${id}" is a modern command of an installed solution or for all tables. Nobody can change it here.`);
    }

    function own(draft: OwnRibbon, name: string): OwnButton {
        const found = findOwn(draft, name);
        if (found.own) return found.own;
        checkClassic(found.control);
        throw new PlanError(`"${name}" belongs to Microsoft or an installed solution, so nobody can delete it. Use hide.`);
    }

    /** Lets everything of a button change. One of Microsoft gets an own version for that. */
    function withOwn(draft: OwnRibbon, name: string): OwnRibbon {
        const found = findOwn(draft, name);
        if (found.own) return draft;
        checkClassic(found.control);
        checkHome(found.control.id);
        if (hiddenPlaces(draft, location).has(found.control.id)) throw new PlanError(`"${name}" cannot change while it is hidden.`);
        const next = withOwnVersion(draft, found.control.id, basis);
        if (next) return next;
        throw new PlanError(
            `"${name}" cannot change here: it belongs to the very top, only comes back once this plan has been published, or the app does not tell everything about it.`,
        );
    }

    /** One of Microsoft stays the original when this changes nothing. */
    function changed(draft: OwnRibbon, name: string, change: (draft: OwnRibbon) => OwnRibbon): OwnRibbon {
        const from = withOwn(draft, name);
        const next = change(from);
        return changesBetween(from, next).length ? next : draft;
    }

    const commandChanged = (draft: OwnRibbon, name: string, change: (draft: OwnRibbon) => OwnRibbon): OwnRibbon =>
        changed(draft, name, (from) => withCommandChanged(from, own(from, name), { known: bar?.commands ?? {}, prefix, surroundings }, change));

    function placeIn(draft: OwnRibbon, place: PlannedPlace): Place {
        const name = "into" in place ? place.into : "before" in place ? place.before : place.after;
        const found = findOwn(draft, name);
        if (!("into" in place)) return { beside: (found.own ?? found.control).id, side: "before" in place ? "before" : "after" };
        const lists = found.own ? found.own.menu : (found.control.menu?.map(({ id }) => id) ?? null);
        if (!lists) throw new PlanError(`"${name}" is not a menu.`);
        const list = lists.at(-1);
        if (list === undefined) throw new PlanError(`The app fills the menu "${name}" itself, so nothing can be put into it.`);
        return { into: list };
    }

    /** Where the numbers leave no room, a button goes on to the next place. The user sees that; an AI must be told. */
    function checkNeighbour(shown: AppBar | null, all: OwnButton[], id: string, { beside, side }: Extract<Place, { beside: string }>) {
        const inMenus = all.flatMap(({ menu }) => menu ?? []).map((list) => entriesOf(all, list));
        const inBar = shown ? [shown.groups.flatMap(({ list }) => list.controls), ...everyList(shown).map(({ controls }) => controls)] : [];
        const lists = [...inBar, ...inMenus];
        const ids = lists.map((controls) => controls.map((control) => control.id)).find((each) => each.includes(id));
        // The app does not have every button, and then its place shows nowhere.
        if (!ids) return;
        const neighbour = ids[ids.indexOf(id) + (side === "before" ? 1 : -1)];
        if (neighbour === beside) return;
        const free = neighbour === undefined ? "" : ` The next free place is ${side} "${neighbour}".`;
        throw new PlanError(`The numbers of the other buttons leave no room right ${side} "${beside}".${free}`);
    }

    /** The menu for Excel of the subgrid has entries of the view. Nothing can hide or replace them there. */
    function checkHome(id: string): void {
        if (!belongsTo(id, location)) throw new PlanError(`"${id}" cannot change here, because it belongs to the ${locationOf(id)}.`);
    }

    /** Takes the own version of a button of Microsoft away. Null for any other button. */
    function withoutMoved(draft: OwnRibbon, name: string, isShown: boolean): OwnRibbon | null {
        // An entry that has only come along with its menu is there already.
        const isOriginal = isShown ? ownVersions(draft) : takenOriginals(draft, surroundings);
        const button = ownOf(draft).find((each) => each.id === name && isOriginal(each));
        if (button && isBound(button)) checkHome(name);
        return button ? withoutOwnVersion(draft, button, isShown, basis) : null;
    }

    /** A button that can move, by its name in the plan. */
    function movable(draft: OwnRibbon, name: string): Omit<Movable, "canBeEntry"> {
        const found = findOwn(draft, name);
        if (found.own) {
            if (isBound(found.own)) checkHome(found.own.id);
            if (ownVersions(draft)(found.own)) return { id: found.own.id, action: found.own.list === null ? null : found.own.action };
            if (replacesAnother(draft, found.own)) throw new PlanError(`"${found.own.id}" stands in the place of another button and cannot be moved.`);
            return found.own;
        }
        checkClassic(found.control);
        const { id } = found.control;
        checkHome(id);
        if (hiddenPlaces(draft, location).has(id)) throw new PlanError(`"${id}" cannot move while it is hidden.`);
        const shown = barOf(draft);
        if (!shown || !movableIn(draft, shown).has(id))
            throw new PlanError(
                `"${id}" cannot move here: it belongs to the very top, only comes back once this plan has been published, or the app does not tell everything about it.`,
            );
        return { id, action: null };
    }

    function move(draft: OwnRibbon, button: Omit<Movable, "canBeEntry">, planned: PlannedPlace): OwnRibbon {
        const place = placeIn(draft, planned);
        const moved = moveAny(draft, button, place, basis);
        if (moved === draft)
            throw new PlanError(
                bar
                    ? "It cannot stand there, or it does already. Modern commands and buttons of the ribbon cannot stand in the same menu, and only modern commands in groups the ribbon does not have."
                    : `The places in the bar are not known: the app did not tell its bar (${barProblem}).`,
            );
        const all = ownOf(moved);
        const { canBeEntry, list } = all.find(({ id }) => id === button.id) ?? {};
        const shown = barOf(moved);
        if ("beside" in place) checkNeighbour(shown, all, button.id, place);
        const menus = [...all.flatMap(({ menu }) => menu ?? []), ...(shown ? everyControl(shown) : []).flatMap(({ menu }) => menu?.map(({ id }) => id) ?? [])];
        if (!canBeEntry && menus.some((id) => id === list)) throw new PlanError("Only plain buttons and menus can stand in a menu.");
        return moved;
    }

    function add(draft: OwnRibbon, { name, label, menu, classic, onlyInApp, place }: Extract<PlannedChange, { do: "addButton" }>): OwnRibbon {
        const shown = barOf(draft);
        const isTaken = [...ownOf(draft), ...(shown ? everyControl(shown) : [])].some(({ id }) => id === name);
        if (isTaken || newButtons.has(name)) throw new PlanError(`There is a button "${name}" already. Choose another name.`);
        // The entry of a menu has to be of the same kind.
        const into = place && placeIn(draft, place);
        const neighbours =
            into && "beside" in into ? [...(shown ? everyList(shown) : [])].find(({ controls }) => controls.some(({ id }) => id === into.beside)) : null;
        const ownNeighbour = into && "beside" in into ? ownOf(draft).find(({ id }) => id === into.beside)?.list : null;
        const list = into && "into" in into ? into.into : (neighbours?.id ?? ownNeighbour ?? undefined);
        const isModern = (list === undefined ? null : isMenuOfModern(draft, shown, list)) ?? (!classic && location !== "top");
        if (onlyInApp !== null && !isModern) throw new PlanError("Every app shows a button of the ribbon. Only a modern command can be for one app.");
        const wanted: NewButton = { kind: menu ? "menu" : "button", location, prefix, label, isModern };
        const { ribbon, button } = addButton(draft, published, wanted, surroundings);
        const app = apps.find((each) => each.name === onlyInApp);
        const limited = app ? setApp(ribbon, button, app) : ribbon;
        const placed = place ? move(limited, button, place) : limited;
        newButtons.set(name, button.id);
        missing.delete(name);
        return placed;
    }

    /** An own button whose command can change, with that command. */
    function commanded(draft: OwnRibbon, name: string) {
        const button = own(draft, name);
        const command = commandOf(draft, button, surroundings);
        if (command) return { button, command: command.xml };
        throw new PlanError(
            `"${button.id}" runs a command the app does not tell everything about, or one that is missing. Nobody can change what it does or when it shows.`,
        );
    }
    const partsOf = (command: ReturnType<typeof commanded>["command"], list: string) =>
        elementsOf(command)
            .filter(({ name }) => name === list)
            .flatMap(elementsOf);

    function actionAt(draft: OwnRibbon, name: string, at: number): OwnButton {
        const { button, command } = commanded(draft, name);
        if (at >= partsOf(command, "Actions").length) throw new PlanError(`A click on this button does nothing at place ${at}.`);
        return button;
    }

    function conditionAt(draft: OwnRibbon, name: string, { type, id }: ConditionName): OwnButton {
        const { button, command } = commanded(draft, name);
        const names = partsOf(command, RULES[type].list).map(({ attributes }) => attributes.Id);
        if (!names.includes(id)) throw new PlanError(`This button has no ${type} condition "${id}". It has: ${names.join(", ") || "none"}.`);
        return button;
    }

    const isThere = (draft: OwnRibbon, { type, id }: ConditionName) =>
        surroundings.has(referenceKey({ what: RULES[type].what, id })) || draft.parts.some((part) => RULE_TYPES[part.xml.name] === type && part.id === id);

    /** Whether this can never hold in this bar. It is no mistake as one of several alternatives, because the bars may share a condition. */
    function neverHolds(demand: SingleDemand): boolean {
        if (demand.kind === "selection" && location === "form") return demand.minimum > 0 !== demand.inverted;
        return demand.kind === "formState" && location === "view" && !demand.inverted;
    }

    /** What the app fills in from a list or a form never arrives at the very top. */
    function checkParameters(parameters: Parameter[]) {
        const empty = parameters.find(({ element, value }) => element === "CrmParameter" && /Selected|^PrimaryControl/.test(value));
        if (location === "top" && empty) throw new PlanError(`At the very top "${empty.value}" is always empty, so a function cannot use it there.`);
    }

    /** The very top has only the page around it. */
    function checkAtTop(demand: SingleDemand) {
        if (demand.kind === "javascript") checkParameters(demand.parameters);
        if (demand.kind === "selection" || demand.kind === "value")
            throw new PlanError("At the very top there are no selected rows and no record whose columns a condition could ask for.");
        if (demand.kind === "privilege" && demand.table === null) throw new PlanError("At the very top a condition about a privilege must name a table.");
    }

    function checkDemand(demand: Demand) {
        if (location === "top") alternativesIn(demand).forEach(checkAtTop);
        if (alternativesIn(demand).every(neverHolds)) {
            const reason = location === "form" ? "A form has no selected rows" : "A view has no form";
            throw new PlanError(`${reason}, so this never holds there and the button would never show.`);
        }
        if (!typeFor(alternativesIn(demand).map(({ kind }) => kind)))
            throw new PlanError("One condition cannot ask for all of this. Use several, all of them must hold.");
    }

    function condition(draft: OwnRibbon, change: Extract<PlannedChange, { do: "addCondition" }>): OwnRibbon {
        const { button, command } = commanded(draft, change.button);
        const wanted = change.condition;
        if (goesByFormula(command)) throw new PlanError(`A Power Fx formula decides alone about "${button.id}". Remove the condition "${FORMULA}" first.`);
        if ("id" in wanted) {
            if (!isThere(draft, wanted)) throw new PlanError(`There is no ${wanted.type} condition "${wanted.id}".`);
            const demand = demandIn(draft, wanted);
            if (demand) checkDemand(demand);
            return addCondition(draft, button, wanted, prefix, surroundings);
        }
        checkDemand(wanted);
        return makeCondition(draft, button, wanted, prefix, surroundings)?.ribbon ?? draft;
    }

    function otherCondition(draft: OwnRibbon, { button: name, condition, to, forAll }: Extract<PlannedChange, { do: "changeCondition" }>): OwnRibbon {
        const button = conditionAt(draft, name, condition);
        const now = demandIn(draft, condition);
        const instead = "Take it away from this button and add a new one instead.";
        if (!now) throw new PlanError(`The condition "${condition.id}" cannot be changed. ${instead}`);
        if (alternativesIn(to).length < alternativesIn(now).length)
            throw new PlanError(`This leaves out some of what is enough for "${condition.id}". ${instead}`);
        if (forAll && isOthersToo(draft, condition, surroundings))
            throw new PlanError(
                `A button of Microsoft or an installed solution also goes by "${condition.id}", so it can only change for this one. Leave forAll out.`,
            );
        checkDemand(to);
        return changeCondition(draft, button, to, { name: condition, forAll }, prefix, surroundings)?.ribbon ?? draft;
    }

    function text(draft: OwnRibbon, { button: name, text, value, language }: Extract<PlannedChange, { do: "setText" }>): OwnRibbon {
        if (text === "label" && !value) throw new PlanError("The label must not be empty.");
        const button = own(draft, name);
        const attribute = TEXTS[text];
        const wanted = language === null ? textsOf(draft, button, attribute).map((each) => each.language) : [language];
        // A text for everybody only begins to differ between the languages when the plan names one.
        const all = language === null ? [] : languages;
        const next = wanted.reduce((texts, each) => setText(texts, button, { attribute, language: each }, value, surroundings, all), draft);
        const forAll = textsOf(next, button, attribute).find((each) => each.language === null);
        if (language !== null && value && languages.length > 1 && forAll && next !== draft)
            throw new PlanError(
                "This text is not there yet or belongs to Microsoft, so every language would get it. Set it without language first, then it can differ.",
            );
        return next;
    }

    /** A button of Microsoft or an installed solution whose icon can change. */
    function othersIcon(draft: OwnRibbon, control: BarControl): IconOwner {
        checkClassic(control);
        const { id, written } = control;
        const owner = { id, action: null };
        if (hiddenPlaces(draft, location).has(id)) throw new PlanError(`The icon of "${id}" cannot change while it is hidden.`);
        checkHome(id);
        if (written) return { ...owner, written };
        if ([draft, published].some((each) => givenImage(each, owner) !== null)) return owner;
        throw new PlanError(
            coveredPlaces(published).has(id)
                ? `The icon of "${id}" can only change once this plan has been published and the button is back.`
                : `The icon of "${id}" cannot change, because only the app knows how this button is written.`,
        );
    }

    function click(draft: OwnRibbon, { button, at, action }: Extract<PlannedChange, { do: "setAction" }>): OwnRibbon {
        const parameters = action.kind === "javascript" ? action.parameters : null;
        checkParameters(parameters ?? []);
        const wanted = action.kind === "url" ? action : { ...action, parameters: parameters ?? undefined };
        if (at !== null) return setAction(draft, actionAt(draft, button, at), at, wanted, surroundings);
        const { button: found, command } = commanded(draft, button);
        if (found.modern && action.kind === "url")
            throw new PlanError("A modern command cannot open an address, only call a function. A new button can with classic: true.");
        if (found.modern && partsOf(command, "Actions").length)
            throw new PlanError("A modern command does only one thing. Change the one at place 0. A new button can do more with classic: true.");
        return setAction(draft, found, partsOf(command, "Actions").length, wanted, surroundings);
    }

    function apply(draft: OwnRibbon, change: PlannedChange): OwnRibbon {
        switch (change.do) {
            case "addButton":
                return add(draft, change);
            case "moveButton":
                return move(draft, movable(draft, change.button), change.place);
            case "deleteButton":
                return withoutMoved(draft, change.button, false) ?? deleteButton(draft, own(draft, change.button), surroundings);
            case "setText":
                return changed(draft, change.button, (from) => text(from, change));
            case "setIcon": {
                const found = findOwn(draft, change.button);
                // The app could not fill the menu any more if only its icon were written.
                if (!found.own && found.control.menu && change.icon !== null)
                    return changed(draft, change.button, (from) => withIcon(from, published, own(from, change.button), change.icon, prefix, surroundings));
                return withIcon(draft, published, found.own ?? othersIcon(draft, found.control), change.icon, prefix, surroundings);
            }
            case "hide": {
                if (hiddenPlaces(draft, location).has(change.button)) return draft;
                const taken = withoutMoved(draft, change.button, false);
                if (taken) return taken;
                const found = findOwn(draft, change.button);
                if (found.own) throw new PlanError(`"${change.button}" is an own button. Use deleteButton.`);
                checkClassic(found.control);
                checkHome(found.control.id);
                return hide(draft, published, found.control.id, prefix, surroundings);
            }
            case "showAgain": {
                const original = withoutMoved(draft, change.button, true);
                if (original) return original;
                if (!hiddenPlaces(draft, location).has(change.button)) throw new PlanError(`This ribbon does not hide "${change.button}".`);
                const shown = shownAgain(draft, change.button, basis);
                if (!shown) throw new PlanError(`"${change.button}" only comes back once its menu is the original again. Use showAgain for that one first.`);
                return shown;
            }
            case "setAction":
                return commandChanged(draft, change.button, (from) => click(from, change));
            case "removeAction":
                return commandChanged(draft, change.button, (from) => removeAction(from, actionAt(from, change.button, change.at), change.at, surroundings));
            case "addCondition":
                return commandChanged(draft, change.button, (from) => condition(from, change));
            case "changeCondition":
                return commandChanged(draft, change.button, (from) => otherCondition(from, change));
            case "removeCondition":
                return commandChanged(draft, change.button, (from) =>
                    removeCondition(from, conditionAt(from, change.button, change.condition), change.condition, surroundings),
                );
        }
    }

    const steps: PlanStep[] = [];
    let { ribbon } = base;
    function problemOf(change: PlannedChange | Unusable): Unusable | null {
        if (!("do" in change)) return change;
        try {
            const next = apply(ribbon, change);
            // A plan may name the text of every language, also where it stays.
            if (change.do !== "setText" && !changesBetween(ribbon, next).length) throw new PlanError("This changes nothing.");
            ribbon = next;
            return null;
        } catch (error) {
            if (!(error instanceof PlanError)) throw error;
            return { problem: error.message, adds: change.do === "addButton" ? change.name : null };
        }
    }
    for (const [index, change] of planned.entries()) {
        const unusable = problemOf(change);
        if (unusable && unusable.adds !== null && !newButtons.has(unusable.adds)) missing.set(unusable.adds, `change ${index} does not work`);
        // Another new button may get the id, but not the name.
        const left = new Set(ownOf(ribbon).map(({ id }) => id));
        for (const [name, id] of newButtons) {
            if (left.has(id)) continue;
            newButtons.delete(name);
            missing.set(name, `change ${index} deletes it`);
        }
        steps.push({ ribbon, problem: unusable?.problem ?? null });
    }
    const shown = { bar: barOf(ribbon), barProblem: gapsIn(base, ribbon) };
    return { steps, ...shown, newButtons: Object.fromEntries(newButtons) };
}
