/** Writes changes of a ribbon into the recorded data of the app, the way Dataverse does it. */
import { ribbonId, type AppMetadata, type RawCommand, type RawControl, type RawParameter } from "../../core/ribbon/appBar";
import { labelIdOf, type RawRule } from "../../core/ribbon/conditions";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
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

/** Changes the data of one bar. An own part gets there only when a button of the bar needs it. */
export function redrawBar(bar: AppMetadata, before: OwnRibbon, after: OwnRibbon): void {
    const ribbon = bar.Ribbons?.[0];
    if (!ribbon) return;
    const table = after.table;
    const [commands, enableRules, displayRules, hidden] = (["Commands", "EnableRules", "DisplayRules", "HideCustomActions"] as const).map(
        (section) => ((ribbon[section] ??= {})[table] ??= {}) as Record<string, unknown>,
    ) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>, Record<string, { Location: string }>];
    const sections: Record<string, Record<string, unknown>> = {
        CommandDefinition: commands,
        EnableRule: enableRules,
        DisplayRule: displayRules,
        HideCustomAction: hidden,
    };
    const groups = [ribbon.Layout?.Tabs, ribbon.Layout?.ContextualTabs].flatMap((tabs) => tabs?.Tab ?? []).flatMap((tab) => tab.Groups?.Group ?? []);
    const keepControls = (keep: (control: RawControl) => boolean) => {
        for (const { Controls } of groups) if (Controls?.Items) Controls.Items = Controls.Items.filter(keep);
    };

    const changes = changesBetween(before, after);
    for (const { part, before: old } of changes) {
        const section = sections[part.kind];
        if (old && section) Reflect.deleteProperty(section, part.id);
        if (part.kind === "LocLabel") bar.Labels = bar.Labels?.filter((label) => label.LabelColumnName !== part.id);
        const ids = old && part.kind === "CustomAction" ? withDescendants(old).map((element) => element.attributes.Id) : [];
        keepControls((control) => control.SolutionUniqueName !== OWN.SolutionUniqueName || !ids.includes(ribbonId(control.Id)));
    }
    for (const { part, after: current } of changes) {
        const { Location = "" } = current?.attributes ?? {};
        if (current && part.kind === "HideCustomAction") hidden[part.id] = { Location, ...OWN };
        if (!current || part.kind !== "CustomAction") continue;
        const items = groups.find((group) => `${ribbonId(group.Controls?.Id ?? "")}._children` === Location)?.Controls?.Items;
        for (const { attributes } of withDescendants(current).filter((element) => element.name === "Button")) {
            const position = items?.findIndex((other) => Number(other.Sequence) > Number(attributes.Sequence)) ?? 0;
            items?.splice(position < 0 ? items.length : position, 0, { ...attributes, Id: attributes.Id ?? "", ...OWN });
        }
    }
    keepControls((control) => !Object.values(hidden).some((hide) => hide.Location === ribbonId(control.Id)));

    const definitionOf = (kind: string, id: string) => after.parts.find((part) => part.xml.name === kind && part.id === id)?.xml;
    const fill = (kind: string, id: string, write: (xml: XmlElement) => object) => {
        const xml = definitionOf(kind, id);
        const section = sections[kind];
        if (xml && section) section[id] ??= { ...write(xml), ...OWN };
    };
    for (const { Command = "", LabelText = "" } of groups.flatMap((group) => group.Controls?.Items ?? [])) {
        const id = ribbonId(Command);
        fill("CommandDefinition", id, rawCommand);
        const command = commands[id] as RawCommand | undefined;
        for (const rule of command?.EnableRules ?? []) fill("EnableRule", rule, (xml) => ({ Rules: elementsOf(xml).map(rawRule) }));
        for (const rule of command?.DisplayRules ?? []) fill("DisplayRule", rule, (xml) => ({ Rules: elementsOf(xml).map(rawRule) }));
        const labelId = labelIdOf(LabelText);
        const label = labelId === null ? undefined : definitionOf("LocLabel", labelId);
        if (labelId === null || !label || bar.Labels?.some((each) => each.LabelColumnName === labelId)) continue;
        const [title] = withDescendants(label).flatMap((element) => element.attributes.description ?? []);
        bar.Labels = [...(bar.Labels ?? []), { LabelColumnName: labelId, Value: title ?? "" }];
    }
}
