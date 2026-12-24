/**
 * The proof that a published change has reached the app. The app does not draw from the ribbon tables but from a copy of
 * its own, which may stay old without a word. So every changed part is looked up in that copy.
 */
import type { DataverseClient } from "../ports";
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { loadAppData, rawControls, ribbonId, type RawCommand, type RawControl, type RawParameter } from "./appBar";
import { checksOfApp, checksOfXml, type Check, type RawRule } from "./conditions";
import { BAR_LOCATIONS, type BarLocation } from "./location";
import { CONTROLS, locationFinder } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";
import { changesBetween, type PartName, type RibbonChange } from "./ribbonChanges";

export interface AppProof {
    /** Changes the app does not know yet. */
    missing: PartName[];
    /** Changes its data does not show, such as a rule nobody uses. Nothing can be said about them. */
    unseen: PartName[];
}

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

/** What can be compared of a part, or null when the tool cannot tell how the app would write it. */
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

function ruleFacts(checks: Check[], parameters: unknown[]): Facts {
    const facts = JSON.stringify([checks, parameters]);
    return facts.includes('"kind":"other"') ? null : facts;
}

function factsOfXml(part: XmlElement): Facts {
    if (part.name === "HideCustomAction") return part.attributes.Location ?? "";
    const inside = (name: string) => elementsOf(part).filter((element) => element.name === name);
    const parameters = withDescendants(part)
        .filter((element) => element.name.endsWith("Parameter"))
        .map(parameterOfXml);
    if (parameters.includes(undefined)) return null;
    if (part.name === "CommandDefinition") {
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
    return ruleFacts(checksOfXml(part), parameters);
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

function isSameControl(control: RawControl, { attributes }: XmlElement): boolean {
    const command = control.Command === undefined ? undefined : ribbonId(control.Command).toLowerCase();
    return command === attributes.Command?.toLowerCase() && CONTROL_ATTRIBUTES.every((name) => control[name] === attributes[name]);
}

/** Reads the data of all three bars and tells how the app sees a part. */
async function readApp(client: DataverseClient, table: string) {
    const bars = await Promise.all(BAR_LOCATIONS.map(async (location) => ({ location, data: await loadAppData(client, table, location) })));
    const ownIn = <T>(entry: (T & { SolutionUniqueName?: string }) | undefined) => (entry?.SolutionUniqueName === "Active" ? [entry] : []);

    /** The own controls with this id. Two bars may have one each, so the bar counts where it is known. */
    const controls = (id: string | undefined, bar: BarLocation | null) =>
        bars
            .filter(({ location }) => bar === null || bar === location)
            .flatMap(({ location, data }) => rawControls(data, location))
            .filter((control) => ribbonId(control.Id) === id)
            .flatMap(ownIn);

    const entries = (part: XmlElement): Facts[] => {
        const { Id = "", HideActionId = "" } = part.attributes;
        return bars.flatMap(({ data }) => {
            const ribbon = data.Ribbons?.[0];
            if (part.name === "CommandDefinition") return ownIn(ribbon?.Commands?.[table]?.[Id]).map(factsOfCommand);
            if (part.name === "EnableRule") return ownIn(ribbon?.EnableRules?.[table]?.[Id]).map(factsOfRule);
            if (part.name === "DisplayRule") return ownIn(ribbon?.DisplayRules?.[table]?.[Id]).map(factsOfRule);
            if (part.name === "HideCustomAction") return ownIn(ribbon?.HideCustomActions?.[table]?.[HideActionId]).map((hidden) => hidden.Location);
            return [];
        });
    };
    /** The text of a label in the language of the user. */
    const text = (id: string | undefined) => bars.flatMap(({ data }) => data.Labels ?? []).find((label) => label.LabelColumnName === id)?.Value;

    return {
        /** Whether the app has the part exactly like this. Null when its data does not tell. */
        has(part: XmlElement, bar: BarLocation | null): boolean | null {
            const inside = withDescendants(part);
            if (part.name === "CustomAction") {
                const own = inside.filter((element) => CONTROLS.has(element.name));
                return own.length ? own.every((element) => controls(element.attributes.Id, bar).some((control) => isSameControl(control, element))) : null;
            }
            if (part.name === "LocLabel") {
                const shown = text(part.attributes.Id);
                return shown === undefined ? null : inside.some((element) => element.attributes.description === shown);
            }
            const facts = factsOfXml(part);
            const found = entries(part);
            return !found.length || [facts, ...found].includes(null) ? null : found.every((each) => each === facts);
        },
        /** Whether nothing of a deleted part is left. */
        hasNot(part: XmlElement, bar: BarLocation | null): boolean {
            if (part.name === "CustomAction")
                return withDescendants(part).every((element) => !element.attributes.Id || !controls(element.attributes.Id, bar).length);
            return part.name === "LocLabel" ? text(part.attributes.Id) === undefined : !entries(part).length;
        },
    };
}

export async function proveInApp(client: DataverseClient, before: OwnRibbon, after: OwnRibbon): Promise<AppProof> {
    const app = await readApp(client, after.table);
    const barIn = ({ parts }: OwnRibbon) => {
        const barAt = locationFinder(parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction"));
        return (xml: XmlElement) => barAt(xml.attributes.Location ?? "");
    };
    const [barBefore, barAfter] = [barIn(before), barIn(after)];
    const evidenceFor = ({ before: old, after: current }: RibbonChange) => {
        if (!current) return !old || app.hasNot(old, barBefore(old)) ? "arrived" : "missing";
        const arrived = app.has(current, barAfter(current));
        if (arrived === false) return "missing";
        // When the old form fits as well, the data does not show the difference.
        return arrived === null || (old && app.has(old, barBefore(old))) ? "unseen" : "arrived";
    };
    const proofs = changesBetween(before, after).map((change) => ({ part: change.part, evidence: evidenceFor(change) }));
    const having = (evidence: string) => proofs.filter((proof) => proof.evidence === evidence).map((proof) => proof.part);
    const missing = having("missing");
    // Parts are only in the data when a button needs them. While a button is missing, their absence says nothing.
    return { missing, unseen: missing.length ? [] : having("unseen") };
}
