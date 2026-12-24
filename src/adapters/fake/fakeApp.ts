/** Writes changes of a ribbon into the recorded data of the app, the way Dataverse does it. */
import { ribbonId, type AppMetadata, type RawCommand, type RawControl, type RawParameter } from "../../core/ribbon/appBar";
import { labelIdOf, type RawRule } from "../../core/ribbon/conditions";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { controlsIn } from "../../core/ribbon/ownButtons";
import { isKeptFromApp } from "../../core/ribbon/appProof";
import { changesBetween } from "../../core/ribbon/ribbonChanges";
import { elementsOf, withDescendants, type XmlElement } from "../../core/xml/xml";

/** Marks what somebody customized in the environment. */
const OWN = { SolutionUniqueName: "Active" };
const PARAMETERS: Record<string, number> = { PrimaryControl: 5, SelectedControl: 12, SelectedControlSelectedItemIds: 23 };

const childrenOf = (element: XmlElement, list: string) =>
    elementsOf(element)
        .filter((child) => child.name === list)
        .flatMap(elementsOf);

function rawParameter({ name, attributes: { Value = "" } }: XmlElement): RawParameter {
    if (name === "StringParameter") return { ParameterType: 21, Value };
    const type = name === "CrmParameter" ? PARAMETERS[Value] : undefined;
    if (!type) throw new Error(`The fake does not know the parameter ${name} ${Value}.`);
    return { ParameterType: type, Value: null };
}

const rawCommand = (command: XmlElement): RawCommand => ({
    EnableRules: childrenOf(command, "EnableRules").map((rule) => rule.attributes.Id ?? ""),
    DisplayRules: [...childrenOf(command, "DisplayRules").map((rule) => rule.attributes.Id ?? ""), "Mscrm.OutlookRenderTypeWeb"],
    Actions: childrenOf(command, "Actions").map((action) => ({ Attributes: action.attributes, Parameters: elementsOf(action).map(rawParameter) })),
});

function rawRule(rule: XmlElement): RawRule {
    const { InvertResult, Field, Value, FunctionName, Library } = rule.attributes;
    const inverted = { InvertResult: InvertResult === "true" };
    if (rule.name === "ValueRule") return { __type: "ValueRulePart", ...inverted, Field, Value };
    if (rule.name === "CustomRule") return { __type: "JavaScriptRulePart", ...inverted, FunctionName, Library, Parameters: elementsOf(rule).map(rawParameter) };
    throw new Error(`The fake does not know how the app writes a ${rule.name}.`);
}

const isOwn = (entry: unknown) => (entry as { SolutionUniqueName?: string } | undefined)?.SolutionUniqueName === OWN.SolutionUniqueName;

function rawControl(element: XmlElement): RawControl {
    const { Id = "", ...attributes } = element.attributes;
    const sections = childrenOf(element, "Menu").map((section) => {
        const [list] = elementsOf(section).filter((child) => child.name === "Controls");
        return { Item: { Id: list?.attributes.Id, Items: list ? elementsOf(list).map(rawControl) : [] } };
    });
    return { ...attributes, Id, ...OWN, ...(sections.length && { Menu: { MenuSection: sections } }) };
}

const groupsOf = (bar: AppMetadata) => {
    const layout = bar.Ribbons?.[0]?.Layout;
    return [layout?.Tabs, layout?.ContextualTabs].flatMap((tabs) => tabs?.Tab ?? []).flatMap((tab) => tab.Groups?.Group ?? []);
};

/**
 * Changes the data of one bar. An own command, rule or text gets there only when a button of the bar needs it. What
 * Microsoft had in the place of a deleted part comes back from `original`, the bar as it was recorded, without own texts.
 */
export function redrawBar(bar: AppMetadata, original: AppMetadata, before: OwnRibbon, after: OwnRibbon): void {
    const [ribbon, recorded] = [bar.Ribbons?.[0], original.Ribbons?.[0]];
    if (!ribbon || !recorded) return;
    const table = after.table;
    const SECTIONS = { CommandDefinition: "Commands", EnableRule: "EnableRules", DisplayRule: "DisplayRules", HideCustomAction: "HideCustomActions" } as const;
    /** The entries of the app for a kind of part, by id. */
    const entriesOf = (kind: string): Record<string, unknown> => {
        const section = Object.hasOwn(SECTIONS, kind) ? SECTIONS[kind as keyof typeof SECTIONS] : undefined;
        return section ? ((ribbon[section] ??= {})[table] ??= {}) : {};
    };
    const microsofts = (kind: keyof typeof SECTIONS, id: string) => {
        const entry = recorded[SECTIONS[kind]]?.[table]?.[id];
        return isOwn(entry) ? undefined : entry;
    };
    const groups = groupsOf(bar);
    const insert = (control: RawControl, list: string) => {
        const items = groups.find((group) => ribbonId(group.Controls?.Id ?? "") === list)?.Controls?.Items;
        const position = items?.findIndex((other) => Number(other.Sequence) > Number(control.Sequence)) ?? 0;
        items?.splice(position < 0 ? items.length : position, 0, control);
    };
    const keepControls = (keep: (control: RawControl) => boolean) => {
        for (const { Controls } of groups) if (Controls?.Items) Controls.Items = Controls.Items.filter(keep);
    };

    const microsoftsLabels = new Map(original.Labels?.map((label) => [label.LabelColumnName, label.Value]));
    const setLabel = (id: string, title: string | undefined) => {
        const others = bar.Labels?.filter((label) => label.LabelColumnName !== id) ?? [];
        bar.Labels = title === undefined ? others : [...others, { LabelColumnName: id, Value: title }];
    };

    const changes = changesBetween(before, after);
    for (const { part, before: old } of changes) {
        if (!old) continue;
        const entries = entriesOf(part.kind);
        Reflect.deleteProperty(entries, part.id);
        if (part.kind in SECTIONS) {
            const microsoft = microsofts(part.kind as keyof typeof SECTIONS, part.id);
            if (microsoft) entries[part.id] = structuredClone(microsoft);
        }
        if (part.kind === "LocLabel") setLabel(part.id, microsoftsLabels.get(part.id));
        if (part.kind === "CustomAction") {
            const ids = withDescendants(old).map((element) => element.attributes.Id);
            keepControls((control) => !isOwn(control) || !ids.includes(ribbonId(control.Id)));
        }
        if (part.kind === "HideCustomAction")
            for (const { Controls } of groupsOf(original))
                for (const control of Controls?.Items ?? [])
                    if (ribbonId(control.Id) === old.attributes.Location) insert(structuredClone(control), ribbonId(Controls?.Id ?? ""));
    }
    for (const { part, after: current } of changes) {
        const { Location = "" } = current?.attributes ?? {};
        if (current && part.kind === "HideCustomAction") entriesOf(part.kind)[part.id] = { Location, ...OWN };
        if (current && part.kind === "CustomAction")
            for (const control of controlsIn(current)) insert(rawControl(control), Location.replace(/\._children$/, ""));
    }
    const hidden = after.parts.filter((part) => part.xml.name === "HideCustomAction").map((part) => part.xml.attributes.Location);
    keepControls((control) => !hidden.includes(ribbonId(control.Id)));

    const definitionOf = (kind: string, id: string) => after.parts.find((part) => part.xml.name === kind && part.id === id)?.xml;
    const fill = (kind: string, id: string, write: (xml: XmlElement) => object) => {
        const xml = definitionOf(kind, id);
        const entries = entriesOf(kind);
        if (xml && !isOwn(entries[id])) entries[id] = { ...write(xml), ...OWN };
    };
    const withEntries = (control: RawControl): RawControl[] => [
        control,
        ...(control.Menu?.MenuSection ?? []).flatMap((section) => section.Item?.Items ?? []).flatMap(withEntries),
    ];
    for (const { Command = "", LabelText = "" } of groups.flatMap((group) => group.Controls?.Items ?? []).flatMap(withEntries)) {
        const id = ribbonId(Command);
        if (!isKeptFromApp(after, id)) fill("CommandDefinition", id, rawCommand);
        const command = entriesOf("CommandDefinition")[id] as RawCommand | undefined;
        for (const rule of command?.EnableRules ?? []) fill("EnableRule", rule, (xml) => ({ Rules: elementsOf(xml).map(rawRule) }));
        for (const rule of command?.DisplayRules ?? []) fill("DisplayRule", rule, (xml) => ({ Rules: elementsOf(xml).map(rawRule) }));
        const labelId = labelIdOf(LabelText);
        const label = labelId === null ? undefined : definitionOf("LocLabel", labelId);
        if (labelId === null || !label) continue;
        const [title] = withDescendants(label).flatMap((element) => element.attributes.description ?? []);
        setLabel(labelId, title);
    }
    // Last, because the texts of such a button do get there.
    keepControls((control) => !isKeptFromApp(after, ribbonId(control.Command ?? "")));
}
