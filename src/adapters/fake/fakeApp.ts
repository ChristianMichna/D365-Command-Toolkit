/** Writes changes of a ribbon into the recorded data of the app, the way Dataverse does it. */
import { ribbonId, type AppMetadata, type RawCommand, type RawControl, type RawControls, type RawParameter } from "../../core/ribbon/appBar";
import { labelIdOf, type RawRule } from "../../core/ribbon/conditions";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { controlsIn } from "../../core/ribbon/ownButtons";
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

const sectionsOf = (bar: AppMetadata, table: string) => {
    const ribbon = bar.Ribbons?.[0] ?? {};
    const entries = <T>(section: Record<string, Record<string, T>>) => (section[table] ??= {}) as Record<string, unknown>;
    return {
        CommandDefinition: entries((ribbon.Commands ??= {})),
        EnableRule: entries((ribbon.EnableRules ??= {})),
        DisplayRule: entries((ribbon.DisplayRules ??= {})),
        HideCustomAction: entries((ribbon.HideCustomActions ??= {})),
    };
};
/** Every list of controls in a bar, also those of the menus. */
const listsOf = (bar: AppMetadata) => {
    const inside = (list: RawControls | undefined): Array<{ id: string; items: RawControl[] }> =>
        list?.Items
            ? [
                  { id: ribbonId(list.Id ?? ""), items: list.Items },
                  ...list.Items.flatMap((control) => control.Menu?.MenuSection ?? []).flatMap((section) => inside(section.Item)),
              ]
            : [];
    return groupsOf(bar).flatMap((group) => inside(group.Controls));
};

/** The recorded data of a bar without anything the own ribbon brought. */
function withoutOwn(recorded: AppMetadata, own: OwnRibbon): AppMetadata {
    const bar = structuredClone(recorded);
    const ids = new Set(own.parts.map((part) => part.id));
    bar.Labels = bar.Labels?.filter((label) => !ids.has(label.LabelColumnName));
    for (const { items } of listsOf(bar)) items.splice(0, items.length, ...items.filter((control) => !isOwn(control)));
    for (const entries of Object.values(sectionsOf(bar, own.table)))
        for (const id of Object.keys(entries)) if (isOwn(entries[id])) Reflect.deleteProperty(entries, id);
    return bar;
}

/** Rules that keep a button from the app. Measured on a real environment. */
const NOT_FOR_THE_APP = ["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"];

/** The data of a bar as it was recorded, and the ribbon it was recorded with. */
export interface Recording {
    bar: AppMetadata;
    ribbon: OwnRibbon;
}

/** The data of a bar once a ribbon has arrived. An own command, rule or text gets there only when a button of the bar needs it. */
export function redrawBar(recording: Recording, published: OwnRibbon): AppMetadata {
    const { table, parts } = published;
    const bar = withoutOwn(recording.bar, recording.ribbon);
    const sections = sectionsOf(bar, table);
    const recorded = sectionsOf(structuredClone(recording.bar), table);
    const changed = new Set(changesBetween(recording.ribbon, published).map(({ part }) => `${part.kind}|${part.id}`));
    /** What was recorded for a part stays as long as the part does. */
    const write = (kind: "CommandDefinition" | "EnableRule" | "DisplayRule", id: string, entryOf: (xml: XmlElement) => object) => {
        const xml = own(kind, id);
        if (xml) sections[kind][id] = (!changed.has(`${kind}|${id}`) && recorded[kind][id]) || { ...entryOf(xml), ...OWN };
    };
    const own = (kind: string, id: string) => parts.find((part) => part.xml.name === kind && part.id === id)?.xml;
    const lists = listsOf(bar);

    for (const action of parts.filter((part) => part.xml.name === "CustomAction")) {
        const { Location = "" } = action.xml.attributes;
        for (const { id, items } of lists)
            for (const control of controlsIn(action.xml).map(rawControl)) {
                const replaced = items.findIndex((other) => ribbonId(other.Id) === Location);
                const next = items.findIndex((other) => Number(other.Sequence) > Number(control.Sequence));
                if (replaced >= 0) items.splice(replaced, 1, control);
                else if (`${id}._children` === Location) items.splice(next < 0 ? items.length : next, 0, control);
            }
    }
    const hides = parts.filter((part) => part.xml.name === "HideCustomAction");
    for (const { id, xml } of hides) sections.HideCustomAction[id] = { Location: xml.attributes.Location, ...OWN };
    const hidden = new Set(hides.map((part) => part.xml.attributes.Location));
    for (const tabs of [bar.Ribbons?.[0]?.Layout?.Tabs, bar.Ribbons?.[0]?.Layout?.ContextualTabs])
        for (const { Groups } of tabs?.Tab ?? []) if (Groups?.Group) Groups.Group = Groups.Group.filter((group) => !hidden.has(ribbonId(group.Id)));

    const isLeftOut = (control: RawControl) => {
        const { Id, Command = "" } = control;
        const command = own("CommandDefinition", ribbonId(Command));
        const rules = command ? childrenOf(command, "DisplayRules").map((rule) => rule.attributes.Id ?? "") : [];
        if (isOwn(control) && !Command) return true;
        return (hidden.has(ribbonId(Id)) && !isOwn(control)) || rules.some((rule) => NOT_FOR_THE_APP.includes(rule));
    };
    for (const { items } of listsOf(bar)) items.splice(0, items.length, ...items.filter((control) => !isLeftOut(control)));
    for (const { items } of listsOf(bar)) {
        for (const { LabelText = "" } of items) {
            const id = labelIdOf(LabelText) ?? "";
            const label = own("LocLabel", id);
            const [title = ""] = label ? withDescendants(label).flatMap((element) => element.attributes.description ?? []) : [];
            if (label) bar.Labels = [...(bar.Labels ?? []).filter((each) => each.LabelColumnName !== id), { LabelColumnName: id, Value: title }];
        }
        for (const id of items.map((control) => ribbonId(control.Command ?? ""))) {
            write("CommandDefinition", id, rawCommand);
            const { EnableRules = [], DisplayRules = [] } = (sections.CommandDefinition[id] ?? {}) as Partial<RawCommand>;
            const rawRules = (xml: XmlElement) => ({ Rules: elementsOf(xml).map(rawRule) });
            for (const rule of EnableRules) write("EnableRule", rule, rawRules);
            for (const rule of DisplayRules) write("DisplayRule", rule, rawRules);
        }
    }
    return bar;
}
