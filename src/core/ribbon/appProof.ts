/**
 * The proof that a published ribbon has reached the app. The app does not draw from the ribbon tables but from a copy of
 * its own, which may stay old without a word. So nothing in that copy may contradict the new ribbon, and every change has
 * to be found in it. A change it cannot show is named as such.
 */
import type { DataverseClient } from "../ports";
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { loadAppData, placesOf, rawControls, ribbonId, type RawControl } from "./appBar";
import { factsOfCommand, factsOfRule, factsOfXml, type Facts } from "./facts";
import { BAR_LOCATIONS, type BarLocation } from "./location";
import { CONTROLS, locationFinder } from "./ownButtons";
import { loadSharedParts, type OwnRibbon } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey, TABLE_NAME } from "./references";
import { changesBetween, type PartName } from "./ribbonChanges";

export interface AppProof {
    /** What the app does not know yet, or still draws in its old form. */
    missing: PartName[];
    /** Changes its data does not show, such as a rule nobody uses. Nothing can be said about them. */
    unseen: PartName[];
}
type Evidence = "arrived" | "missing" | "unseen";

/** The attributes of a control that reach the app as they are. */
const CONTROL_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription", "Alt", "ModernImage", "Sequence"] as const;
/** Rules of the old client. Dataverse keeps every button with one of them from the app; an own rule that asks for the same does not. */
const OLD_CLIENT_RULES = new Set(["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"]);

/** "Active" marks what somebody customized in this environment. The rest comes from Microsoft and installed solutions. */
const isOwn = (entry: { SolutionUniqueName?: string }) => entry.SolutionUniqueName === "Active";

type Bar = Awaited<ReturnType<typeof loadBar>>;

async function loadBar(client: DataverseClient, table: string, location: BarLocation) {
    const data = await loadAppData(client, table, location);
    const { Commands, EnableRules, DisplayRules, HideCustomActions } = data.Ribbons?.[0] ?? {};
    const factsBy = <T extends { SolutionUniqueName?: string }>(entries: Record<string, T> = {}, factsOf: (entry: T) => Facts) =>
        new Map(Object.entries(entries).map(([id, entry]) => [id, { own: isOwn(entry), facts: factsOf(entry) }]));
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
        hidden: new Map(Object.entries(HideCustomActions?.[table] ?? {}).filter(([, entry]) => isOwn(entry))),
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
    /** False when nobody can expect it in the app: it is hidden, Dataverse keeps it back, or it sits in a tab the app does not show. */
    isExpected: boolean;
}

function controlsOf({ parts }: OwnRibbon, bars: Bar[]): OwnControl[] {
    const of = (kind: string) => parts.map(({ xml }) => xml).filter((xml) => xml.name === kind);
    const actions = of("CustomAction");
    const barAt = locationFinder(actions);
    const hidden = new Set(of("HideCustomAction").map(placeOf));
    const isOld = (command: XmlElement) =>
        withDescendants(command).some(({ name, attributes }) => name === "DisplayRule" && OLD_CLIENT_RULES.has(attributes.Id ?? ""));
    const old = new Set(
        of("CommandDefinition")
            .filter(isOld)
            .map((command) => command.attributes.Id?.toLowerCase()),
    );
    const isOut = ({ attributes: { Id = "", Command } }: XmlElement) => hidden.has(Id) || old.has(Command?.toLowerCase());

    const creators = new Map(
        actions.flatMap((action) =>
            elementsOf(action)
                .flatMap(withDescendants)
                .map(({ attributes }) => [attributes.Id, action]),
        ),
    );
    // The app shows one tab of the ribbon. The ids of the groups in it start alike.
    const tabs = bars.flatMap(({ places }) => [...places.groups].map((group) => group.replace(/[^.]+$/, "")));
    const isInTab = (place: string, seen: string[] = []): boolean => {
        const creator = creators.get(place);
        if (!creator) return tabs.some((tab) => place.startsWith(tab));
        return !seen.includes(place) && isInTab(placeOf(creator), [...seen, place]);
    };

    return actions.flatMap((action) => {
        const place = placeOf(action);
        const isInside = place !== action.attributes.Location;
        const inside =
            (list: string | null, isOutside: boolean) =>
            (element: XmlElement): OwnControl[] => {
                const { attributes } = element;
                const out = isOutside || isOut(element);
                const children = elementsOf(element).flatMap(inside(element.name === "Controls" ? (attributes.Id ?? null) : list, out));
                if (!CONTROLS.has(element.name)) return children;
                const control = {
                    id: attributes.Id ?? "",
                    action: action.attributes.Id ?? "",
                    bar: barAt(action.attributes.Location ?? ""),
                    list,
                    replaces: isInside ? null : place,
                    command: attributes.Command?.toLowerCase() ?? "",
                    look: lookOf(attributes.Command, attributes),
                    isExpected: !out && (!isInside || isInTab(place)),
                };
                return [control, ...children];
            };
        return elementsOf(action).flatMap(inside(isInside ? place : null, false));
    });
}

const sameBar = (a: BarLocation | null, b: BarLocation | null) => a === null || b === null || a === b;

/** Whether two states of the same controls would look different in the app. */
function differ(before: OwnControl[], after: OwnControl[]): boolean {
    const isAmong = (controls: OwnControl[]) => (control: OwnControl) =>
        controls.some(
            (other) =>
                other.id === control.id &&
                other.bar === control.bar &&
                other.look === control.look &&
                (other.list === null || control.list === null || other.list === control.list),
        );
    return !before.every(isAmong(after)) || !after.every(isAmong(before));
}

function actionLookup(bars: Bar[], before: OwnControl[], after: OwnControl[]) {
    return (id: string): Evidence => {
        const [old, current] = [before, after].map((controls) => controls.filter((control) => control.action === id)) as [OwnControl[], OwnControl[]];
        const ids = new Set([...old, ...current].map((control) => control.id));
        const isNear = ({ location }: Bar) => [...old, ...current].some(({ bar }) => sameBar(bar, location));
        const inApp = bars.filter(isNear).flatMap(({ location, controls }) => controls.map((control) => ({ ...control, bar: location })));
        const agrees = (control: OwnControl, shown: (typeof inApp)[number]) =>
            shown.own &&
            control.id === shown.id &&
            control.look === shown.look &&
            sameBar(control.bar, shown.bar) &&
            (control.list === null || control.list === shown.list);
        if (inApp.some((shown) => shown.own && ids.has(shown.id) && !after.some((control) => agrees(control, shown)))) return "missing";

        const isStillThere = ({ id: own, replaces, bar }: OwnControl) =>
            replaces === own
                ? inApp.some((shown) => shown.id === own && !shown.own && sameBar(bar, shown.bar))
                : bars.some(({ location, places }) => sameBar(bar, location) && places.all.has(replaces ?? ""));
        if (current.some(isStillThere)) return "missing";
        const absent = current.filter((control) => !inApp.some((shown) => agrees(control, shown)));
        if (absent.some(({ isExpected }) => isExpected)) return "missing";
        if (absent.length) return "unseen";

        // The app agrees with the new state. Now it matters whether the old one would have looked the same.
        const same = (controls: OwnControl[]) => controls.filter((control) => ids.has(control.id));
        if (differ(same(before), same(after))) return "arrived";
        // Taking the place of another control shows when that puts it into another list, giving it back when the other one returns.
        const isElsewhere = ({ id: moved, list }: OwnControl) => list !== null && inApp.some((shown) => shown.id === moved && shown.list !== list);
        const isBack = ({ replaces }: OwnControl) =>
            replaces !== null && !current.some((control) => control.replaces === replaces) && bars.some(({ places }) => places.all.has(replaces));
        return old.some(isElsewhere) || old.some(isBack) ? "arrived" : "unseen";
    };
}

export async function proveInApp(client: DataverseClient, before: OwnRibbon, after: OwnRibbon): Promise<AppProof> {
    const { table, parts } = after;
    const bars = await Promise.all(BAR_LOCATIONS.map((location) => loadBar(client, table, location)));
    const controls = controlsOf(after, bars);
    // Nothing changed when a publish that broke off is repeated. Then nobody knows what the app has, so everything is looked up.
    const changes = changesBetween(before, after);
    const forAction = actionLookup(bars, changes.length ? controlsOf(before, bars) : [], controls);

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

    function forHiding(id: string, current: XmlElement | null): Evidence {
        const own = bars.flatMap(({ hidden }) => hidden.get(id) ?? []);
        if (!current) return own.length ? "missing" : "arrived";
        const place = placeOf(current);
        // Moving a button of Microsoft is often written as hiding it and adding one with the same id.
        const isMoved = controls.some((control) => control.id === place);
        const isStillThere = ({ places, controls: shown }: Bar) =>
            isMoved ? shown.some((control) => control.id === place && !control.own) : places.all.has(place);
        if (bars.some(isStillThere) || own.some(({ Location }) => Location !== current.attributes.Location)) return "missing";
        return own.length ? "arrived" : "unseen";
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
        const facts = factsOfXml(current);
        if (inApp.some((entry) => !entry.own)) return "missing";
        if (facts === null || inApp.some((entry) => entry.facts === null)) return "unseen";
        if (inApp.some((entry) => entry.facts !== facts)) return "missing";
        return old && factsOfXml(old) === facts ? "unseen" : "arrived";
    }

    function evidenceFor(part: PartName, old: XmlElement | null, current: XmlElement | null): Evidence {
        switch (part.kind) {
            case "CustomAction":
                return forAction(part.id);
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

    /** Own things the app still has although no own ribbon does. The one for all tables shows up in every table. */
    async function leftovers(): Promise<PartName[]> {
        const defined = [...parts, ...(await loadSharedParts(client, table))].flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey));
        const known = new Set(defined.map((key) => key.replaceAll(TABLE_NAME, table)));
        const found = bars.flatMap(({ controls: shown, hidden, definitions }) => {
            const own = (entries: Map<string, { own: boolean }>) => [...entries].flatMap(([id, entry]) => (entry.own ? [id] : []));
            return [
                ...shown.flatMap(({ own: isOwnControl, kind, id }) => (isOwnControl ? [{ kind, id, what: "place" as const }] : [])),
                ...[...hidden.keys()].map((id) => ({ kind: "HideCustomAction", id, what: "action" as const })),
                ...own(definitions.CommandDefinition).map((id) => ({ kind: "CommandDefinition", id, what: "command" as const })),
                ...own(definitions.EnableRule).map((id) => ({ kind: "EnableRule", id, what: "enableRule" as const })),
                ...own(definitions.DisplayRule).map((id) => ({ kind: "DisplayRule", id, what: "displayRule" as const })),
            ];
        });
        const unknown = found.filter((each) => !known.has(referenceKey(each)));
        return [...new Map(unknown.map((each) => [referenceKey(each), { kind: each.kind, id: each.id }])).values()];
    }

    const wanted = changes.length ? changes : parts.map(({ id, xml }) => ({ part: { kind: xml.name, id }, before: null, after: xml }));
    const proofs = wanted.map((change) => ({ part: change.part, evidence: evidenceFor(change.part, change.before, change.after) }));
    const having = (evidence: Evidence) => proofs.filter((proof) => proof.evidence === evidence).map((proof) => proof.part);
    const missing = [...having("missing"), ...(changes.length ? [] : await leftovers())];
    // Parts are only in the data when a button needs them. While a button is missing, their absence says nothing.
    return { missing, unseen: missing.length ? [] : having("unseen") };
}
