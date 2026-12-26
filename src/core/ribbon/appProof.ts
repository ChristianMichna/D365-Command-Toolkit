/**
 * The proof that a published ribbon has reached the app. The app does not draw from the ribbon tables but from a copy of
 * its own, which may stay old without a word. So every changed part has to be found in that copy, its old form must be gone
 * from it, and nothing else of the own ribbon may be old. What the app cannot show is named as such.
 */
import type { DataverseClient } from "../ports";
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { loadAppData, placesOf, rawControls, ribbonId, type RawControl } from "./appBar";
import { factsOfCommand, factsOfRule, factsOfXml, type Facts } from "./facts";
import { isOldClientRule } from "./conditions";
import { belongsTo, sameBar, type BarLocation } from "./location";
import { CONTROLS, locationFinder } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey } from "./references";
import { changesBetween, type PartName, type RibbonChange } from "./ribbonChanges";
import { barsOf, idIn } from "./wholeApp";

export interface AppProof {
    /** What the app does not know yet, or still draws in its old form. */
    missing: PartName[];
    /** Changes its data does not show, such as a rule nobody uses. Nothing can be said about them. */
    unseen: PartName[];
    /**
     * True when the app may only have shown the published ribbon before, as far as anybody knows. Then the app agrees with it as
     * far as its data shows, but nobody knows what else had been there, such as a deleted text. So it proves no change.
     */
    isRepeat: boolean;
}
type Evidence = "arrived" | "missing" | "unseen";
interface Proof {
    part: PartName;
    evidence: Evidence;
}

/** The attributes of a control that reach the app as they are. */
const CONTROL_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription", "Alt", "ModernImage", "Sequence"] as const;

/** "Active" marks what somebody customized in this environment. The rest comes from Microsoft and installed solutions. */
const isOwn = (entry: { SolutionUniqueName?: string }) => entry.SolutionUniqueName === "Active";

export type Bar = Awaited<ReturnType<typeof loadBar>>;

async function loadBar(client: DataverseClient, table: string, location: BarLocation) {
    const data = await loadAppData(client, table, location);
    const { Commands, EnableRules, DisplayRules, HideCustomActions } = data.Ribbons?.[0] ?? {};
    const factsBy = <T extends { SolutionUniqueName?: string }>(entries: Record<string, T> = {}, factsOf: (entry: T) => Facts) =>
        new Map(Object.entries(entries).map(([id, entry]) => [id, { own: isOwn(entry), facts: factsOf(entry) }]));
    const hides = Object.entries(HideCustomActions?.[table] ?? {});
    return {
        location,
        controls: rawControls(data, location).map(({ control, list }) => ({
            kind: control.ControlType ?? "Button",
            id: ribbonId(control.Id),
            own: isOwn(control),
            list,
            look: lookOf(control.Command === undefined ? undefined : ribbonId(control.Command), control),
        })),
        places: placesOf(data, location),
        definitions: {
            CommandDefinition: factsBy(Commands?.[table], factsOfCommand),
            EnableRule: factsBy(EnableRules?.[table], factsOfRule),
            DisplayRule: factsBy(DisplayRules?.[table], factsOfRule),
        },
        hidden: new Map(hides.filter(([, entry]) => isOwn(entry))),
        /** The places Microsoft or an installed solution hides. */
        hiddenByOthers: hides.flatMap(([, entry]) => (isOwn(entry) ? [] : [entry.Location])),
        labels: new Map(data.Labels?.map((label) => [label.LabelColumnName, label.Value])),
    };
}

/** What the app shows of a control. */
const lookOf = (command: string | undefined, attributes: Partial<RawControl>) =>
    JSON.stringify([command?.toLowerCase(), ...CONTROL_ATTRIBUTES.map((name) => attributes[name])]);

/** A control of the ribbon, and how it has to appear in the app. */
interface OwnControl {
    id: string;
    action: string;
    /** Null when nothing tells the bar. */
    bar: BarLocation | null;
    /** The list it is meant to stand in. Null for a control that takes the place of another. */
    list: string | null;
    replaces: string | null;
    command: string;
    look: string;
    /** False when nobody can expect it in the app: it or its group is hidden, Dataverse keeps it back, or it sits in a tab the app does not show. */
    isExpected: boolean;
}

/** What holds for everything inside an element of an action. */
interface Around {
    list: string | null;
    replaces: string | null;
    isExpected: boolean;
}

const actionsOf = ({ parts }: OwnRibbon) => parts.map(({ xml }) => xml).filter((xml) => xml.name === "CustomAction");

const isInside = (action: XmlElement) => placeOf(action) !== action.attributes.Location;

/**
 * Tells what of a ribbon the app has to show, as far as the ribbon and the bars themselves tell.
 * @param shared The parts of the ribbon for all tables.
 * @param oldBars Tell where a control stood that is gone.
 */
function expectations(ribbon: OwnRibbon, bars: Bar[], shared: RibbonPart[], oldBars: Bar[]) {
    const of = (kind: string) => [...shared, ...ribbon.parts].map(({ xml }) => xml).filter((xml) => xml.name === kind);
    const hidden = new Set([...of("HideCustomAction").map((hide) => idIn(ribbon.table, placeOf(hide))), ...bars.flatMap((bar) => bar.hiddenByOthers)]);
    const needsOldClient = (command: XmlElement) =>
        withDescendants(command).some(({ name, attributes }) => name === "DisplayRule" && isOldClientRule({ type: "display", id: attributes.Id ?? "" }));
    // The table's own command takes the place of the one for all tables.
    const isOld = new Map(of("CommandDefinition").map((command) => [command.attributes.Id?.toLowerCase(), needsOldClient(command)]));
    /**
     * Whether the app never gets an element, nor anything inside: a hidden group, a control of the old client, or one without a
     * command. Hiding an own control has no effect. That is how a button of Microsoft is moved: hidden, and added with the same id.
     */
    const isOut = ({ name, attributes: { Id = "", Command } }: XmlElement): boolean => {
        if (isOld.get(Command?.toLowerCase())) return true;
        return CONTROLS.has(name) ? !Command : hidden.has(Id);
    };

    const actions = actionsOf(ribbon);
    const barAt = locationFinder(actions);
    /** The places an action creates, each with the elements it stands in and itself. */
    const placesIn = (
        action: XmlElement,
        parent: XmlElement,
        around: XmlElement[],
    ): Array<{ id: string | undefined; action: XmlElement; path: XmlElement[] }> =>
        elementsOf(parent).flatMap((element) => {
            const path = [...around, element];
            return [{ id: element.attributes.Id, action, path }, ...placesIn(action, element, path)];
        });
    const own = new Map(actions.flatMap((action) => placesIn(action, action, [])).map((place) => [place.id, place]));
    // The app shows one tab of the ribbon. The ids of the groups in it start alike.
    const tabs = bars.flatMap(({ places }) => places.groups.map((group) => group.replace(/[^.]+$/, "")));

    function isShown(place: string, seen: string[]): boolean {
        if (seen.includes(place)) return false;
        const creator = own.get(place);
        if (creator) return !creator.path.some(isOut) && hasPlace(creator.action, [...seen, place]);
        const around = bars.flatMap(({ places }) => places.all.get(place) ?? []);
        // A group the app no longer has does not tell its list, but lists are named after what they are in.
        if ([place, place.replace(/\.Controls$/, ""), ...around].some((id) => hidden.has(id))) return false;
        return tabs.some((tab) => place.startsWith(tab)) || bars.some(({ places }) => places.all.has(place));
    }
    /** Whether the app shows the control an action replaces, as far as anybody knows where it stands. At least its bar has to be known. */
    function hasReplaced(place: string): boolean {
        const bar = barAt(place);
        if (bar === null) return false;
        const known = [...bars, ...oldBars].filter(({ location }) => sameBar(location, bar));
        const around = known.flatMap(({ places }) => places.all.get(place) ?? []);
        if (around.length) return !around.some((id) => id !== place && hidden.has(id));
        // It may stand in a hidden menu or group, which the bars do not have either.
        return ![...hidden].some((id) => belongsTo(id, bar) && !known.some(({ places }) => places.all.has(id)));
    }
    const hasPlace = (action: XmlElement, seen: string[] = []): boolean =>
        isInside(action) ? isShown(placeOf(action), seen) : hasReplaced(action.attributes.Location ?? "");
    return { barAt, isOut, hasPlace };
}

function controlsOf(ribbon: OwnRibbon, bars: Bar[], shared: RibbonPart[], oldBars: Bar[] | null): OwnControl[] {
    const { barAt, isOut, hasPlace } = expectations(ribbon, bars, shared, oldBars ?? []);

    return actionsOf(ribbon).flatMap((action) => {
        const { Id: id = "", Location: location = "" } = action.attributes;
        const place = placeOf(action);
        const bar = barAt(location);
        const controlsIn = (element: XmlElement, around: Around): OwnControl[] => {
            const { attributes } = element;
            const isExpected = around.isExpected && !isOut(element);
            const inside = {
                list: element.name === "Controls" ? (attributes.Id ?? null) : around.list,
                // A group with the id of the old one cannot be told from it.
                replaces: attributes.Id === place ? null : around.replaces,
                isExpected,
            };
            const children = elementsOf(element).flatMap((child) => controlsIn(child, inside));
            if (!CONTROLS.has(element.name)) return children;
            const command = attributes.Command?.toLowerCase() ?? "";
            return [{ id: attributes.Id ?? "", action: id, bar, ...around, isExpected, command, look: lookOf(attributes.Command, attributes) }, ...children];
        };
        const target = isInside(action) ? { list: place, replaces: null } : { list: null, replaces: place };
        return elementsOf(action).flatMap((element) => controlsIn(element, { ...target, isExpected: hasPlace(action) }));
    });
}

const sameList = (a: string | null, b: string | null) => a === null || b === null || a === b;

const isAlike = (a: OwnControl, b: OwnControl) => a.id === b.id && a.look === b.look && sameBar(a.bar, b.bar) && sameList(a.list, b.list);

/** Whether two states of the same controls would look different in the app. */
function differ(before: OwnControl[], after: OwnControl[]): boolean {
    const isAmong = (controls: OwnControl[]) => (control: OwnControl) => controls.some((other) => isAlike(other, control));
    return !before.every(isAmong(after)) || !after.every(isAmong(before));
}

/** Looks up the controls of an action. They count by their own ids, because the app does not know the one of the action. */
function actionLookup(bars: Bar[], before: OwnControl[], after: OwnControl[], isShared: (id: string) => boolean) {
    const inApp = bars.flatMap(({ location, controls }) => controls.map((control) => ({ ...control, bar: location })));
    type Shown = (typeof inApp)[number];
    const isSame = (control: OwnControl, shown: Shown) => control.id === shown.id && sameBar(control.bar, shown.bar);
    const isDrawn = (control: OwnControl) => (shown: Shown) =>
        shown.own && isSame(control, shown) && control.look === shown.look && sameList(control.list, shown.list);
    /** Whether the app has what a control was meant to replace. An own control may have the same id, but it is not the replaced one. */
    const hasReplaced = ({ replaces, bar }: OwnControl) =>
        replaces !== null &&
        bars.some(
            ({ location, places, controls }) =>
                sameBar(bar, location) && places.all.has(replaces) && !controls.some((control) => control.own && control.id === replaces),
        );

    /** Whether the app would look different with the old controls. It is known to agree with the new ones. */
    function showsChange(old: OwnControl[], current: OwnControl[]): boolean {
        const ids = new Set([...old, ...current].map(({ id }) => id));
        const same = (controls: OwnControl[]) => controls.filter(({ id }) => ids.has(id));
        if (differ(same(before), same(after))) return true;
        // Taking the place of another control shows when that puts it into another list, giving it back when the other one returns.
        const isElsewhere = (control: OwnControl) => inApp.some((shown) => isSame(control, shown) && !sameList(control.list, shown.list));
        const isBack = (control: OwnControl) => hasReplaced(control) && !current.some(({ replaces }) => replaces === control.replaces);
        return old.some(isElsewhere) || old.some(isBack);
    }

    return (id: string): Evidence => {
        const [old, current] = [before, after].map((controls) => controls.filter(({ action }) => action === id)) as [OwnControl[], OwnControl[]];
        const drawn = inApp.filter((shown) => shown.own && [...old, ...current].some((control) => isSame(control, shown)));
        const isOutdated = (shown: Shown) => !isShared(shown.id) && !after.some((control) => isDrawn(control)(shown));
        if (drawn.some(isOutdated) || current.some(hasReplaced)) return "missing";
        // Another action adds the same now, as when an entry gets written into its menu. That alone only the environment can tell.
        if (!current.length && old.length && old.every((control) => after.some((other) => isAlike(control, other)))) return "arrived";
        const absent = current.filter((control) => !inApp.some(isDrawn(control)));
        if (absent.length) return absent.some(({ isExpected }) => isExpected) ? "missing" : "unseen";
        return showsChange(old, current) ? "arrived" : "unseen";
    };
}

export const loadBars = (client: DataverseClient, table: string): Promise<Bar[]> =>
    Promise.all(barsOf(table).map((location) => loadBar(client, table, location)));

/** What is known from before the publish. */
export interface Before {
    /** The states the app may have shown until now. Nothing of any of them may be left. */
    mayShow: OwnRibbon[];
    /** What the app had when it still showed the state from before, or null when nobody knows. */
    oldBars: Bar[] | null;
    /** The ribbon for all tables. */
    sharedParts: RibbonPart[];
}

export async function proveInApp(client: DataverseClient, after: OwnRibbon, { mayShow, oldBars, sharedParts }: Before): Promise<AppProof> {
    const { table, parts } = after;
    const bars = await loadBars(client, table);
    // What the ribbon for all tables defines is in the app as well, and looks as if it came from this table.
    const keysOf = (ribbon: RibbonPart[]) => ribbon.flatMap(({ id, xml }) => definitionsIn(id, xml).map((definition) => idIn(table, referenceKey(definition))));
    const shared = new Set(keysOf(sharedParts));
    const isSharedPlace = (id: string) => shared.has(referenceKey({ what: "place", id }));

    const others = mayShow.map((before) => ({ before, changes: changesBetween(before, after) })).filter(({ changes }) => changes.length);
    const states = others.length ? others.map(({ before }) => controlsOf(before, bars, sharedParts, oldBars)) : [controlsOf(after, bars, sharedParts, oldBars)];
    const isIn = (some: Bar[], { id, bar }: OwnControl) =>
        some.some(({ location, controls: shown }) => sameBar(bar, location) && shown.some((control) => control.own && control.id === id));
    /**
     * Whether nobody knows if the app would ever show a control it does not have: every state from before had it already, and the app
     * did not show it then either. Old ribbons are full of such buttons.
     */
    const isDoubtful = (control: OwnControl) => !isIn(bars, control) && states.every((state) => state.some((old) => old.isExpected && isAlike(old, control)));
    const planned = controlsOf(after, bars, sharedParts, oldBars);
    const doubtful = planned.filter((control) => control.isExpected && isDoubtful(control));
    const controls = planned.map((control) => (doubtful.includes(control) ? { ...control, isExpected: false } : control));

    // A button in the app brings its command along, and that one its rules.
    const commands = new Set(controls.filter(({ isExpected }) => isExpected).map(({ command }) => command));
    const rules = new Set(
        parts
            .filter(({ id, xml }) => xml.name === "CommandDefinition" && commands.has(id.toLowerCase()))
            .flatMap(({ xml }) => elementsOf(xml).filter(({ name }) => name !== "Actions"))
            .flatMap(elementsOf)
            .map(({ name, attributes }) => `${name}|${attributes.Id}`),
    );
    const isNeeded = ({ kind, id }: PartName) => (kind === "CommandDefinition" ? commands.has(id.toLowerCase()) : rules.has(`${kind}|${id}`));

    /**
     * Places the app has always shown although it knows that they are hidden. Nobody can expect that to change. A bar that shows one
     * and does not know about it is just old.
     */
    const uselessHides = parts.filter(({ id, xml }) => {
        if (xml.name !== "HideCustomAction" || others.some(({ changes }) => changes.some(({ part }) => part.kind === xml.name && part.id === id))) return false;
        const showing = barsShowing(xml, bars);
        const hasAlwaysShown = ({ location }: Bar) => barsShowing(xml, oldBars ?? []).some((old) => old.location === location);
        return showing.length > 0 && showing.every((bar) => bar.hidden.has(id) && (!oldBars || hasAlwaysShown(bar)));
    });

    function forHiding(id: string, current: XmlElement | null): Evidence {
        const own = bars.flatMap(({ hidden }) => hidden.get(id) ?? []);
        if (!current) return own.length ? "missing" : "arrived";
        if (own.some(({ Location }) => Location !== current.attributes.Location)) return "missing";
        if (barsShowing(current, bars).length) return uselessHides.some((hide) => hide.id === id) ? "unseen" : "missing";
        return own.length ? "arrived" : "unseen";
    }
    function barsShowing(hide: XmlElement, among: Bar[]): Bar[] {
        const place = placeOf(hide);
        // Moving a button of Microsoft is often written as hiding it and adding one with the same id.
        const isMoved = controls.some((control) => control.id === place);
        const isStillThere = ({ places, controls: shown }: Bar) =>
            isMoved ? shown.some((control) => control.id === place && !control.own) : places.all.has(place);
        return among.filter((bar) => belongsTo(place, bar.location) && isStillThere(bar));
    }

    function forLabel(id: string, old: XmlElement | null, current: XmlElement | null): Evidence {
        const titlesOf = (label: XmlElement | null) => (label ? withDescendants(label).flatMap((element) => element.attributes.description ?? []) : []);
        const shown = bars.flatMap(({ labels }) => labels.get(id) ?? []);
        const isOld = shown.some((text) => titlesOf(old).includes(text));
        // Microsoft's text may be back in the place of a deleted one.
        if (!current) return isOld ? "missing" : "arrived";
        if (!shown.every((text) => titlesOf(current).includes(text))) return "missing";
        return isOld || !shown.length ? "unseen" : "arrived";
    }

    /** For commands and rules. An entry that is not own is the one of Microsoft that shall be replaced. */
    function forDefinition(part: PartName, old: XmlElement | null, current: XmlElement | null): Evidence {
        const inApp = bars.flatMap(({ definitions }) => definitions[part.kind as keyof typeof definitions].get(part.id) ?? []);
        if (!current) return inApp.some(({ own }) => own) ? "missing" : "arrived";
        if (!inApp.length) return isNeeded(part) ? "missing" : "unseen";
        if (inApp.some((entry) => !entry.own)) return "missing";
        const facts = factsOfXml(current);
        const oldFacts = old && factsOfXml(old);
        const isStale = ({ facts: shown }: { facts: Facts }) => shown !== null && shown !== facts && (facts !== null || shown === oldFacts);
        if (inApp.some(isStale)) return "missing";
        return facts === null || facts === oldFacts || inApp.some((entry) => entry.facts === null) ? "unseen" : "arrived";
    }

    const barAt = locationFinder([...parts, ...mayShow.flatMap((before) => before.parts)].flatMap(({ xml }) => (xml.name === "CustomAction" ? [xml] : [])));
    /** The ribbon of no table can also change the bars of all tables, and nobody looks at those. */
    const isOutOfSight = (action: XmlElement | null) => {
        const bar = action && barAt(action.attributes.Location ?? "");
        return bar !== null && !bars.some(({ location }) => location === bar);
    };

    function evidenceFor({ part, before: old, after: current }: RibbonChange, forAction: (id: string) => Evidence): Evidence {
        if (isOutOfSight(old) || isOutOfSight(current)) return "unseen";
        // What the app has of a deleted part may be the one of all tables.
        const isTakenOver = old !== null && !current && keysOf([{ id: part.id, xml: old }]).some((key) => shared.has(key));
        if (part.kind === "CustomAction") {
            const evidence = forAction(part.id);
            return isTakenOver && evidence === "arrived" ? "unseen" : evidence;
        }
        if (isTakenOver) return "unseen";
        switch (part.kind) {
            case "HideCustomAction":
                return forHiding(part.id, current);
            case "LocLabel":
                return forLabel(part.id, old, current);
            case "CommandDefinition":
            case "EnableRule":
            case "DisplayRule":
                return forDefinition(part, old, current);
            default:
                return "unseen";
        }
    }

    /**
     * Own controls the app does not have, changed or not. A menu in the place of an old one can take along what others had put into
     * it. Whether something belonged into the old one is only told by the old bars. Without them every absent control is named.
     */
    function absentControls(): Proof[] {
        const lost = oldBars ? controlsOf(after, oldBars, sharedParts, null).filter((control) => control.isExpected && isIn(oldBars, control)) : [];
        const toProof = (evidence: Evidence) => (control: OwnControl) => ({ part: { kind: "CustomAction", id: control.action }, evidence });
        const isAbsent = (control: OwnControl) => !isIn(bars, control);
        const unexpected = oldBars ? doubtful : controls.filter(({ isExpected }) => !isExpected);
        return [...lost.filter(isAbsent).map(toProof("missing")), ...unexpected.filter(isAbsent).map(toProof("unseen"))];
    }

    /** Own things in the app that no known state of the ribbon has. The one for all tables shows up in every table. */
    function leftovers(): Proof[] {
        const known = new Set([...shared, ...keysOf(parts)]);
        const everKnown = [...controls, ...states.flat()];
        const found = bars.flatMap(({ location, controls: drawn, hidden, definitions }) => {
            // The same button may be in the view and in the subgrid.
            const isLeft = ({ id, own }: (typeof drawn)[number]) =>
                own && !isSharedPlace(id) && !everKnown.some((control) => control.id === id && sameBar(control.bar, location));
            const own = (kind: keyof typeof definitions, what: "command" | "enableRule" | "displayRule") =>
                [...definitions[kind]].filter(([id, entry]) => entry.own && !known.has(referenceKey({ what, id }))).map(([id]) => ({ kind, id }));
            return [
                ...drawn.filter(isLeft).map(({ kind, id }) => ({ kind, id })),
                ...[...hidden.keys()].filter((id) => !known.has(referenceKey({ what: "action", id }))).map((id) => ({ kind: "HideCustomAction", id })),
                ...own("CommandDefinition", "command"),
                ...own("EnableRule", "enableRule"),
                ...own("DisplayRule", "displayRule"),
            ];
        });
        return found.map((part) => ({ part, evidence: "missing" }));
    }

    function proofsOf(changes: RibbonChange[], before: OwnControl[]): Proof[] {
        const forAction = actionLookup(bars, before, controls, isSharedPlace);
        return changes.map((change) => ({ part: change.part, evidence: evidenceFor(change, forAction) }));
    }

    const everything = parts.map(({ id, xml }) => ({ part: { kind: xml.name, id }, before: null, after: xml }));
    const proofs = [
        ...others.flatMap(({ changes }, index) => proofsOf(changes, states[index] ?? [])),
        // What nobody has changed counts when it is wrong. That the app never shows it only matters when there is nothing else to say.
        ...proofsOf(everything, []).filter(({ evidence }) => evidence === "missing" || !others.length),
        ...leftovers(),
        ...absentControls(),
        ...uselessHides.map(({ id }): Proof => ({ part: { kind: "HideCustomAction", id }, evidence: "unseen" })),
    ];
    const having = (evidence: Evidence) => {
        const found = proofs.filter((proof) => proof.evidence === evidence);
        return [...new Map(found.map(({ part }) => [`${part.kind}|${part.id}`, part])).values()];
    };
    const missing = having("missing");
    // Parts are only in the data when a button needs them. While a button is missing, their absence says nothing.
    return { missing, unseen: missing.length ? [] : having("unseen"), isRepeat: !others.length };
}
