/** The changes of a draft the way a user thinks of them: by button, and in terms of what the button is and does. */
import { hasCopiedCommand } from "./commandEditing";
import { conditionKey, type Condition } from "./conditions";
import { textsOf, type TextAttribute } from "./editing";
import { hiddenPlace, placesOfHides } from "./hiding";
import { belongsTo, isModernGroup } from "./location";
import { ownVersions } from "./movingOriginals";
import { ownChains, RULE_TYPES, type Action, type Chain } from "./ownChains";
import type { OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn } from "./references";
import { restyledBy } from "./restyling";
import { changesBetween, type RibbonChange } from "./ribbonChanges";

export type ButtonFact = { button: OwnButton } &
    /**
     * `version`: the ribbon has an own version of a button of Microsoft now, in the same place. `command`: that one has its own conditions and
     * its own click, and how they differ from those of Microsoft the ribbon does not tell.
     */
    (
        | { kind: "added" | "deleted" | "moved" | "version" | "command" | "icon" | "app" | "entryOrder" }
        /** What becomes of a button of Microsoft without the own version of it: nobody sees it, or it is as Microsoft made it. */
        | { kind: "hidden" | "original" }
        /** `language` is null when the text has only one, or none. Texts that have changed in the same way are one fact. */
        | { kind: "text"; attributes: TextAttribute[]; language: string | null; before: string; after: string }
        | { kind: "conditionAdded" | "conditionRemoved" | "conditionChanged"; condition: Condition }
        | { kind: "function"; actions: Action[] }
    );

export interface ChangeGroup {
    /** The button it is about; for a menu with entries, the menu. Null when no own button needs the changed part. */
    button: OwnButton | null;
    /** What has changed at the button, at the entries written into it and at buttons that share a changed part with it. Empty when only the XML can tell. */
    facts: ButtonFact[];
    /** Every changed part of a ribbon is in exactly one group. */
    changes: RibbonChange[];
}

const TEXTS: TextAttribute[] = ["LabelText", "ToolTipTitle", "ToolTipDescription"];
/** What belongs to a button. A place it names belongs to somebody else. */
const BELONGINGS = new Set(["command", "enableRule", "displayRule", "label"]);

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The same id may be in the view and in the subgrid. */
const keyOf = ({ id, location }: OwnButton) => `${id}|${location}`;

function textFacts([old, before]: [OwnButton, OwnRibbon], [button, after]: [OwnButton, OwnRibbon]): ButtonFact[] {
    const said = (ribbon: OwnRibbon, of: OwnButton) => TEXTS.flatMap((attribute) => textsOf(ribbon, of, attribute));
    const spoken = new Set([...said(before, old), ...said(after, button)].flatMap(({ language }) => language ?? []));
    const changed = TEXTS.flatMap((attribute) => {
        const [was, is] = [textsOf(before, old, attribute), textsOf(after, button, attribute)];
        const all = [...new Set([...was, ...is].map(({ language }) => language))];
        // A text without a language shows in every one.
        const languages = all.length > 1 ? all.filter((language) => language !== null) : all;
        const textIn = (texts: typeof was, language: string | null) => texts.find((each) => [language, null].includes(each.language))?.text ?? "";
        const pairs = languages.map((language) => ({
            language: spoken.size > 1 ? language : null,
            before: textIn(was, language),
            after: textIn(is, language),
        }));
        return pairs.filter((pair) => pair.before !== pair.after).map((pair) => ({ attribute, pair }));
    });
    const pairs = changed.map(({ pair }) => pair).filter((pair, index, all) => all.findIndex((other) => isSame(other, pair)) === index);
    return pairs.map((pair) => ({
        button,
        kind: "text",
        attributes: changed.filter((each) => isSame(each.pair, pair)).map(({ attribute }) => attribute),
        ...pair,
    }));
}

/** @param rules The changed ones, by `conditionKey`. */
function factsBetween(old: Chain, current: Chain, rules: Set<string>): ButtonFact[] {
    const { button } = current;
    const facts: ButtonFact[] = [];
    // The number of an entry that is written into its menu means nothing.
    const hasNewNumber = old.button.sequence !== button.sequence && !(old.button.isInline && button.isInline);
    if (old.button.list !== button.list || hasNewNumber) facts.push({ button, kind: "moved" });
    if (!isSame(old.button.icon, button.icon)) facts.push({ button, kind: "icon" });
    // The menu of somebody else may be for one app only, which the ribbon does not say.
    const isKnown = button.modern?.app || isModernGroup(button.list ?? "");
    if (old.button.modern?.app !== button.modern?.app && isKnown) facts.push({ button, kind: "app" });
    if (old.foreignCommand && hasCopiedCommand(button)) return [...facts, { button, kind: "command" }];
    const before = new Map(old.conditions.map((condition) => [conditionKey(condition), condition]));
    for (const condition of current.conditions) {
        const key = conditionKey(condition);
        if (!before.has(key)) facts.push({ button, kind: "conditionAdded", condition });
        // What a function gets is no part of the checks, so the rule itself has to tell.
        else if (rules.has(key)) facts.push({ button, kind: "conditionChanged", condition });
    }
    const kept = new Set(current.conditions.map(conditionKey));
    for (const [key, condition] of before) if (!kept.has(key)) facts.push({ button, kind: "conditionRemoved", condition });
    if (!isSame(old.actions, current.actions)) facts.push({ button, kind: "function", actions: current.actions });
    return facts;
}

/** Whether the entries that are written into a menu and stay there have changed places. */
function hasNewOrder(menu: OwnButton, before: OwnButton[], after: OwnButton[]): boolean {
    const entries = (buttons: OwnButton[], list: string) => buttons.filter((each) => each.isInline && each.list === list).map(keyOf);
    return (menu.menu ?? []).some((list) => {
        const [old, current] = [entries(before, list), entries(after, list)];
        return !isSame(
            old.filter((key) => current.includes(key)),
            current.filter((key) => old.includes(key)),
        );
    });
}

export function groupChanges(before: OwnRibbon, after: OwnRibbon): ChangeGroup[] {
    const changes = changesBetween(before, after);
    if (!changes.length) return [];
    const [old, current] = [ownChains(before, null), ownChains(after, null)];
    const buttonsOf = (chains: Chain[]) => new Map(chains.map((chain) => [keyOf(chain.button), chain]));
    const [oldChains, currentChains] = [buttonsOf(old), buttonsOf(current)];

    /** An action whose button now stands in another one, such as an entry taken into a menu, belongs to that one. */
    const homeOf = (action: string): string => {
        if (after.parts.some(({ id, xml }) => xml.name === "CustomAction" && id === action)) return action;
        const moved = old.flatMap(({ button }) => (button.action === action ? (currentChains.get(keyOf(button)) ?? []) : []));
        // An own version keeps the icon the button had been given before.
        const restyled = before.parts.flatMap(({ id, xml }) => (id === action ? (restyledBy(xml) ?? []) : []))[0];
        const version = current.find(({ button }) => button.id === restyled && ownVersions(after)(button));
        return (moved[0] ?? version)?.button.action ?? action;
    };

    /** Who needs each part. It belongs to the first of them. */
    const needing = new Map<RibbonPart["xml"], string[]>();
    for (const { parts } of [after, before]) {
        const definers = new Map(parts.flatMap((part) => definitionsIn(part.id, part.xml).map((each) => [referenceKey(each), part])));
        const take = (part: RibbonPart, home: string) => {
            const known = needing.get(part.xml) ?? [];
            if (known.includes(home)) return;
            needing.set(part.xml, [...known, home]);
            // It runs the command of Microsoft. An own version of that is a change of its own.
            if (restyledBy(part.xml) !== null) return;
            for (const reference of referencesIn(part.xml)) {
                const needed = BELONGINGS.has(reference.what) && definers.get(referenceKey(reference));
                if (needed) take(needed, home);
            }
        };
        for (const part of parts) if (part.xml.name === "CustomAction") take(part, homeOf(part.id));
        // A button of Microsoft that has been moved is hidden and added again.
        for (const part of parts) {
            const place = hiddenPlace(part, after.table);
            const moved = [...current, ...old].find(({ button }) => button.id === place && belongsTo(place, button.location));
            if (moved) take(part, homeOf(moved.button.action));
        }
    }

    const homesOf = ({ before, after }: RibbonChange) => [after, before].flatMap((xml) => (xml && needing.get(xml)) ?? []);
    const byHome = new Map<string, RibbonChange[]>();
    const others: ChangeGroup[] = [];
    for (const change of changes) {
        const [home] = homesOf(change);
        if (home === undefined) others.push({ button: null, facts: [], changes: [change] });
        else byHome.set(home, [...(byHome.get(home) ?? []), change]);
    }

    const changedRules = new Set(
        changes.flatMap(({ part: { kind, id } }) => {
            const type = RULE_TYPES[kind];
            return type ? [conditionKey({ type, id })] : [];
        }),
    );
    const [wasVersion, isVersion] = [ownVersions(before), ownVersions(after)];
    const hidden = new Set(placesOfHides(after));
    /** Whether a button is an entry that has only come along with a menu of Microsoft. */
    const isAlong = ({ button, foreignCommand }: Chain, all: Chain[], isOriginal: typeof isVersion) =>
        (foreignCommand || hasCopiedCommand(button)) && button.isInline && all.some((each) => each.button.action === button.action && isOriginal(each.button));
    const factsOf = (key: string): ButtonFact[] => {
        const [was, is] = [oldChains.get(key), currentChains.get(key)];
        if (!is) {
            if (!was) return [];
            const { button } = was;
            const wasAlong = isAlong(was, old, wasVersion);
            if (!wasAlong && !wasVersion(button)) return [{ button, kind: "deleted" }];
            if (hidden.has(button.id) && belongsTo(button.id, button.location)) return [{ button, kind: "hidden" }];
            return wasAlong ? [] : [{ button, kind: "original" }];
        }
        const { button } = is;
        if (!was) {
            const isOriginal = isVersion(button);
            if (!isOriginal && !isAlong(is, current, isVersion)) return [{ button, kind: "added" }];
            const place: ButtonFact[] = isOriginal ? [{ button, kind: button.list === null ? "version" : "moved" }] : [];
            return hasCopiedCommand(button) ? [...place, { button, kind: "command" }] : place;
        }
        const order = hasNewOrder(
            button,
            old.map((chain) => chain.button),
            current.map((chain) => chain.button),
        );
        return [
            ...textFacts([was.button, before], [button, after]),
            ...factsBetween(was, is, changedRules),
            ...(order ? [{ button, kind: "entryOrder" as const }] : []),
        ];
    };
    const buttonsAt = (home: string) => [...current, ...old].map(({ button }) => button).filter((button) => homeOf(button.action) === home);
    const named = new Set<string>();
    const homes = [...new Set([...current, ...old].map(({ button }) => homeOf(button.action)))];
    const withButton = [...new Set([...homes, ...byHome.keys()])].flatMap((home) => {
        const own = byHome.get(home);
        if (!own) return [];
        // Buttons that only change because they share a part with this one.
        const sharing = own.flatMap(homesOf).filter((each) => !byHome.has(each) && !named.has(each));
        sharing.forEach((each) => named.add(each));
        const buttons = [home, ...new Set(sharing)].flatMap(buttonsAt);
        return [{ button: buttons[0] ?? null, facts: [...new Set(buttons.map(keyOf))].flatMap(factsOf), changes: own }];
    });
    return [...withButton, ...others];
}
