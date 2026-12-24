/**
 * The proof that a published change has reached the app. The app does not draw from the ribbon tables but from a copy of
 * its own, which may stay old without a word. So every changed part is looked up in that copy, in its new form as well
 * as in its old one.
 */
import type { DataverseClient } from "../ports";
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { loadAppData, rawControls, ribbonId, type RawCommand, type RawControl, type RawParameter } from "./appBar";
import { checksOfApp, checksOfXml, type Check, type RawRule } from "./conditions";
import { BAR_LOCATIONS, type BarLocation } from "./location";
import { CONTROLS, locationFinder } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";
import { changesBetween, type PartName } from "./ribbonChanges";

export interface AppProof {
    /** Changes the app does not know yet. */
    missing: PartName[];
    /** Changes its data does not show, such as a rule nobody uses. Nothing can be said about them. */
    unseen: PartName[];
}
type Evidence = "arrived" | "missing" | "unseen";

/** The numbers that stand in the data of the app for the values Dataverse fills in. Read off Microsoft's own commands. */
const FILLED_IN: Record<string, number> = {
    PrimaryEntityTypeCode: 1,
    PrimaryEntityTypeName: 2,
    FirstPrimaryItemId: 4,
    PrimaryControl: 5,
    SelectedEntityTypeCode: 7,
    SelectedEntityTypeName: 8,
    FirstSelectedItemId: 10,
    SelectedControl: 12,
    CommandProperties: 17,
    SelectedControlSelectedItemIds: 23,
    SelectedControlSelectedItemReferences: 24,
    SelectedControlAllItemCount: 25,
};
/** The attributes of a control that reach the app as they are. */
const CONTROL_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription", "Alt", "ModernImage", "Sequence"] as const;
/** Rules Dataverse adds on the way to the app: the first one to every command, the others to some of Microsoft's. */
const ADDED_RULES = new Set<unknown>([
    "Mscrm.OutlookRenderTypeWeb",
    "Mscrm.IsEntityEnabledForCharts",
    "Mscrm.DisplayCharts",
    "Mscrm.NotOffline",
    "Mscrm.OpenCustomizations",
]);

/** Rules of the old client. Dataverse keeps every button with one of them from the app; an own rule that asks for the same does not. */
const OLD_CLIENT_RULES = ["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"];

/** Whether Dataverse keeps the buttons of this own command from the app. */
export const isKeptFromApp = (ribbon: OwnRibbon, command: string | undefined) => {
    const definition = ribbon.parts.find(({ id, xml }) => xml.name === "CommandDefinition" && id.toLowerCase() === command?.toLowerCase());
    return (
        !!definition && withDescendants(definition.xml).some(({ name, attributes }) => name === "DisplayRule" && OLD_CLIENT_RULES.includes(attributes.Id ?? ""))
    );
};

/** What can be compared of a command or a rule, or null when the tool cannot tell how the app would write it. */
type Facts = string | null;

const parameterOfXml = ({ name, attributes: { Value = "" } }: XmlElement) => (name === "CrmParameter" ? FILLED_IN[Value] : Value.toLowerCase());
const parameterOfApp = ({ ParameterType, Value }: RawParameter) => (Value === null ? ParameterType : String(Value).toLowerCase());

const commandFacts = (enable: unknown[], display: unknown[], actions: Array<Record<string, unknown>>, parameters: unknown[]) =>
    JSON.stringify([
        enable,
        display.filter((id) => !ADDED_RULES.has(id)),
        actions.map(({ FunctionName, Library, Address }) => [FunctionName, Library, Address]),
        parameters,
    ]);

const isUnknown = (check: Check): boolean => check.kind === "other" || (check.kind === "anyOf" && check.groups.flat().some(isUnknown));
const ruleFacts = (checks: Check[], parameters: unknown[]): Facts => (checks.some(isUnknown) ? null : JSON.stringify([checks, parameters]));

function factsOfXml(part: XmlElement): Facts {
    const inside = (name: string) => elementsOf(part).filter((element) => element.name === name);
    const parameters = withDescendants(part)
        .filter((element) => element.name.endsWith("Parameter"))
        .map(parameterOfXml);
    if (parameters.includes(undefined)) return null;
    if (part.name !== "CommandDefinition") return ruleFacts(checksOfXml(part), parameters);
    const ids = (list: string) =>
        inside(list)
            .flatMap(elementsOf)
            .map((rule) => rule.attributes.Id);
    const actions = inside("Actions").flatMap(elementsOf);
    return commandFacts(
        ids("EnableRules"),
        ids("DisplayRules"),
        actions.map((action) => action.attributes),
        parameters,
    );
}

const factsOfCommand = ({ EnableRules, DisplayRules, Actions }: RawCommand): Facts =>
    commandFacts(
        EnableRules,
        DisplayRules,
        Actions.map((action) => action.Attributes),
        Actions.flatMap((action) => action.Parameters.map(parameterOfApp)),
    );

function factsOfRule({ Rules }: { Rules: RawRule[] }): Facts {
    const parametersOf = (rule: RawRule): RawParameter[] => [
        ...((rule.Parameters as RawParameter[] | null | undefined) ?? []),
        ...(rule.OrGroups ?? []).flatMap((group) => group.Rules).flatMap(parametersOf),
    ];
    return ruleFacts(checksOfApp(Rules), Rules.flatMap(parametersOf).map(parameterOfApp));
}

/** A control an action adds, and the list it is meant to stand in. Null when the action puts it in the place of another. */
interface AddedControl {
    element: XmlElement;
    list: string | null;
}
function controlsOf(action: XmlElement | null): AddedControl[] {
    const inside =
        (list: string | null) =>
        (element: XmlElement): AddedControl[] => [
            ...(CONTROLS.has(element.name) ? [{ element, list }] : []),
            ...elementsOf(element).flatMap(inside(element.name === "Controls" ? (element.attributes.Id ?? null) : list)),
        ];
    const [, list = null] = /^(.*)\._children$/.exec(action?.attributes.Location ?? "") ?? [];
    return action ? inside(list)(action) : [];
}

/** What the app shows of a control. */
const lookOfXml = ({ element: { attributes }, list }: AddedControl) =>
    JSON.stringify([list, attributes.Command?.toLowerCase(), ...CONTROL_ATTRIBUTES.map((name) => attributes[name])]);
const lookOfApp = (control: RawControl, list: string | null) =>
    JSON.stringify([
        list,
        control.Command === undefined ? undefined : ribbonId(control.Command).toLowerCase(),
        ...CONTROL_ATTRIBUTES.map((name) => control[name]),
    ]);

/** "Active" marks what somebody customized in this environment. The rest comes from Microsoft and installed solutions. */
const isOwn = (entry: { SolutionUniqueName?: string }) => entry.SolutionUniqueName === "Active";

export async function proveInApp(client: DataverseClient, before: OwnRibbon, after: OwnRibbon): Promise<AppProof> {
    const { table, parts } = after;
    const bars = await Promise.all(
        BAR_LOCATIONS.map(async (location) => {
            const data = await loadAppData(client, table, location);
            return { location, ribbon: data.Ribbons?.[0], labels: data.Labels ?? [], controls: rawControls(data, location) };
        }),
    );
    const labels = bars.flatMap((bar) => bar.labels);
    const entries = <T>(pick: (ribbon: NonNullable<(typeof bars)[number]["ribbon"]>) => T | undefined): T[] =>
        bars.flatMap(({ ribbon }) => (ribbon && pick(ribbon)) ?? []);

    const actionsOf = (ribbon: OwnRibbon) => ribbon.parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction");
    const barBefore = locationFinder(actionsOf(before));
    const barAfter = locationFinder(actionsOf(after));
    /** The controls in the bar of an action, or in all bars when nothing tells which one it is. */
    const controlsNear = (bar: BarLocation | null) => bars.filter(({ location }) => bar === null || bar === location).flatMap(({ controls }) => controls);
    const now = actionsOf(after).flatMap((action) =>
        controlsOf(action).map(({ element }) => ({ id: element.attributes.Id, bar: barAfter(action.attributes.Location ?? "") })),
    );
    /** The lists the app must have: those it shows and the own ones. A place of the old client is none of them. */
    const lists = new Set([
        ...bars.flatMap(({ controls }) => controls.map(({ list }) => list)),
        ...actionsOf(after).flatMap((action) => withDescendants(action).flatMap(({ attributes }) => attributes.Id ?? [])),
    ]);

    function forAction(old: XmlElement | null, current: XmlElement | null): Evidence {
        const oldBar = barBefore(old?.attributes.Location ?? "");
        const isLeft = ({ element }: AddedControl) =>
            !now.some(({ id, bar }) => id === element.attributes.Id && (bar === null || oldBar === null || bar === oldBar)) &&
            controlsNear(oldBar).some(({ control }) => isOwn(control) && ribbonId(control.Id) === element.attributes.Id);
        if (controlsOf(old).some(isLeft)) return "missing";

        const near = controlsNear(barAfter(current?.attributes.Location ?? ""));
        const isThere = (added: AddedControl) =>
            near.some(
                ({ control, list }) =>
                    isOwn(control) &&
                    ribbonId(control.Id) === added.element.attributes.Id &&
                    lookOfApp(control, added.list === null ? null : list) === lookOfXml(added),
            );
        const added = controlsOf(current);
        const absent = added.filter((control) => !isThere(control));
        const isExpected = ({ list }: AddedControl) => list === null || lists.has(list);
        if (absent.some(isExpected) && !added.some(({ element }) => isKeptFromApp(after, element.attributes.Command))) return "missing";
        if (absent.length) return "unseen";
        const looks = JSON.stringify(added.map(lookOfXml));
        return looks === JSON.stringify(controlsOf(old).map(lookOfXml)) ? "unseen" : "arrived";
    }

    function forHiding(old: XmlElement | null, current: XmlElement | null): Evidence {
        const id = (current ?? old)?.attributes.HideActionId ?? "";
        const own = entries((ribbon) => ribbon.HideCustomActions?.[table]?.[id]).filter(isOwn);
        if (!current) return own.length ? "missing" : "arrived";
        const place = current.attributes.Location;
        const isStillThere = bars.some(({ controls }) => controls.some(({ control }) => ribbonId(control.Id) === place));
        if (isStillThere || own.some((hidden) => hidden.Location !== place)) return "missing";
        return own.length ? "arrived" : "unseen";
    }

    function forLabel(old: XmlElement | null, current: XmlElement | null): Evidence {
        const titlesOf = (label: XmlElement | null) => (label ? withDescendants(label).flatMap((element) => element.attributes.description ?? []) : []);
        const shown = labels.find((label) => label.LabelColumnName === (current ?? old)?.attributes.Id)?.Value;
        // Microsoft's text may be back in the place of a deleted one.
        if (!current) return shown !== undefined && titlesOf(old).includes(shown) ? "missing" : "arrived";
        if (shown === undefined) return "unseen";
        if (!titlesOf(current).includes(shown)) return "missing";
        return titlesOf(old).includes(shown) ? "unseen" : "arrived";
    }

    /** For commands and rules. An entry that is not own is the one of Microsoft that shall be replaced. */
    function forDefinition(old: XmlElement | null, current: XmlElement | null, inApp: Array<{ facts: Facts; own: boolean }>): Evidence {
        if (!current) return inApp.some(({ own }) => own) ? "missing" : "arrived";
        if (!inApp.length) return "unseen";
        const facts = factsOfXml(current);
        if (inApp.some((entry) => !entry.own)) return "missing";
        if (facts === null || inApp.some((entry) => entry.facts === null)) return "unseen";
        if (inApp.some((entry) => entry.facts !== facts)) return "missing";
        return old && factsOfXml(old) === facts ? "unseen" : "arrived";
    }

    function evidenceFor({ kind, id }: PartName, old: XmlElement | null, current: XmlElement | null): Evidence {
        switch (kind) {
            case "CustomAction":
                return forAction(old, current);
            case "HideCustomAction":
                return forHiding(old, current);
            case "LocLabel":
                return forLabel(old, current);
            case "CommandDefinition": {
                const inApp = entries((ribbon) => ribbon.Commands?.[table]?.[id]).map((entry) => ({ facts: factsOfCommand(entry), own: isOwn(entry) }));
                return forDefinition(old, current, inApp);
            }
            case "EnableRule":
            case "DisplayRule": {
                const inApp = entries((ribbon) => ribbon[`${kind}s`]?.[table]?.[id]).map((entry) => ({ facts: factsOfRule(entry), own: isOwn(entry) }));
                return forDefinition(old, current, inApp);
            }
            default:
                return "unseen";
        }
    }

    // Nothing changed when a publish that broke off is repeated. Then the whole ribbon is looked up.
    const changes = changesBetween(before, after);
    const wanted = changes.length ? changes : parts.map(({ id, xml }) => ({ part: { kind: xml.name, id }, before: null, after: xml }));
    const proofs = wanted.map((change) => ({ part: change.part, evidence: evidenceFor(change.part, change.before, change.after) }));
    const having = (evidence: Evidence) => proofs.filter((proof) => proof.evidence === evidence).map((proof) => proof.part);
    const missing = having("missing");
    // Parts are only in the data when a button needs them. While a button is missing, their absence says nothing.
    return { missing, unseen: missing.length ? [] : having("unseen") };
}
