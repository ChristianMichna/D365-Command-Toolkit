/** Changes to a ribbon, the way an editor would make them. */
import { partOf, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { FILLED_IN, filledIn, type FilledIn, type Parameter } from "../../src/core/ribbon/parameters";
import { parseXml, writeXml } from "../../src/core/xml/xml";

/** Everything the app fills in, and something of every other kind a function can get. A click gets nothing for a yes that is written as 1. */
export const EVERY_KIND: Parameter[] = [
    ...Object.keys(FILLED_IN).map((name) => filledIn(name as FilledIn)),
    { element: "StringParameter", value: ' a "B" <c> ' },
    { element: "StringParameter", value: "" },
    { element: "IntParameter", value: "-7" },
    { element: "DecimalParameter", value: "1.50" },
    { element: "BoolParameter", value: "false" },
    { element: "BoolParameter", value: "1" },
];

export function edited(ribbon: OwnRibbon, id: string, from: string, to: string): OwnRibbon {
    let count = 0;
    const parts = ribbon.parts.map((part) => {
        if (part.id !== id) return part;
        const before = writeXml(part.xml);
        const after = before.replace(new RegExp(from), to);
        if (after !== before) count++;
        return partOf(parseXml(after));
    });
    if (count !== 1) throw new Error(`${count} changes of "${from}" in ${id}`);
    return { ...ribbon, parts };
}

/** Without every part whose id starts like this. */
export const without = (ribbon: OwnRibbon, start: string): OwnRibbon => ({ ...ribbon, parts: ribbon.parts.filter((part) => !part.id.startsWith(start)) });

export const withParts = (ribbon: OwnRibbon, ...xml: string[]): OwnRibbon => ({
    ...ribbon,
    parts: [...ribbon.parts, ...xml.map(parseXml).map(partOf)],
});

/** The parts of a button on the form of the lab table that calls a function of the lab. */
export const button = (id: string, label: string): string[] => [
    `<CustomAction Id="${id}.CustomAction" Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children" Sequence="55"><CommandUIDefinition><Button Id="${id}.Button" Command="${id}.Command" LabelText="$LocLabels:${id}.Label" ToolTipTitle="${label}" TemplateAlias="o1" Sequence="55" ModernImage="Edit" /></CommandUIDefinition></CustomAction>`,
    `<CommandDefinition Id="${id}.Command"><EnableRules><EnableRule Id="${id}.Enable" /></EnableRules><DisplayRules /><Actions><JavaScriptFunction Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.hello"><CrmParameter Value="PrimaryControl" /><StringParameter Value="a &amp; b" /></JavaScriptFunction></Actions></CommandDefinition>`,
    `<EnableRule Id="${id}.Enable"><CustomRule Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.canRun" Default="false" InvertResult="false"><CrmParameter Value="PrimaryControl" /></CustomRule></EnableRule>`,
    `<LocLabel Id="${id}.Label"><Titles><Title description="${label}" languagecode="1033" /></Titles></LocLabel>`,
];

/** A menu on the form of the lab table. Its entries run the command of the first own button. */
export const menu = (id: string, ...entries: string[]): string =>
    `<CustomAction Id="${id}.CustomAction" Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children" Sequence="90"><CommandUIDefinition><FlyoutAnchor Id="${id}.Menu" Command="cmdkit.lab.R1.Command" LabelText="Menu" TemplateAlias="o1" Sequence="90"><Menu Id="${id}.Menu.Menu"><MenuSection Id="${id}.Section" Sequence="10"><Controls Id="${id}.Controls">${entries
        .map((entry, index) => `<Button Id="${id}.${entry}" Command="cmdkit.lab.R1.Command" LabelText="${entry}" Sequence="${index + 1}" />`)
        .join("")}</Controls></MenuSection></Menu></FlyoutAnchor></CommandUIDefinition></CustomAction>`;

/** A button that runs the command of the first own button, put into a list by an action of its own. */
export const placedIn = (list: string, id: string, sequence: number): string =>
    `<CustomAction Id="${id}.CustomAction" Location="${list}._children" Sequence="95"><CommandUIDefinition><Button Id="${id}" Command="cmdkit.lab.R1.Command" LabelText="${id}" Sequence="${sequence}" /></CommandUIDefinition></CustomAction>`;

/**
 * A menu whose entries stand in another order than their numbers say. Measured: what is written into the menu keeps its order whatever
 * its numbers, the rest finds its place by its number. Among the same number the sequence of the action decides.
 */
export const mixedMenu = (id: string): string[] => [
    [30, 10, 20].reduce((xml, number, index) => xml.replace(`Sequence="${index + 1}" />`, `Sequence="${number}" />`), menu(id, "A", "B", "C")),
    placedIn(`${id}.Controls`, `${id}.D`, 15),
    placedIn(`${id}.Controls`, `${id}.E`, 35),
    placedIn(`${id}.Controls`, `${id}.F`, 5),
    placedIn(`${id}.Controls`, `${id}.G`, 5).replace('Sequence="95"', 'Sequence="91"'),
];
export const mixedOrder = (id: string) => ["G", "F", "D", "A", "B", "C", "E"].map((key) => `${id}.${key}`);

/** Moves a button of Microsoft on the form into the first group, the way the Ribbon Workbench writes it: hidden, and added again with the same id. */
export const moved = (id: string): string[] => [
    `<HideCustomAction HideActionId="${id}.Hide" Location="${id}" />`,
    `<CustomAction Id="${id}.CustomAction" Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children" Sequence="95"><CommandUIDefinition><Button Id="${id}" Command="cmdkit.lab.R1.Command" LabelText="Moved" TemplateAlias="o1" Sequence="95" /></CommandUIDefinition></CustomAction>`,
];

/** A group on the form with a button in it, and another button that gets there by an action of its own. */
export const ownGroup = (id: string): string[] => {
    const inGroup = (key: string) => `<Button Id="${id}.${key}" Command="cmdkit.lab.R1.Command" LabelText="${key}" Sequence="10" TemplateAlias="o1" />`;
    return [
        `<CustomAction Id="${id}.CustomAction" Location="Mscrm.Form.cmdkit_lab.MainTab.Groups._children" Sequence="110"><CommandUIDefinition><Group Id="${id}" Command="Mscrm.Enabled" Title="Own" Template="Mscrm.Templates.Flexible2" Sequence="110"><Controls Id="${id}.Controls">${inGroup("A")}</Controls></Group></CommandUIDefinition></CustomAction>`,
        `<CustomAction Id="${id}.B.CustomAction" Location="${id}.Controls._children" Sequence="120"><CommandUIDefinition>${inGroup("B")}</CommandUIDefinition></CustomAction>`,
    ];
};

/** Hides a group of Microsoft on the form. */
export const hiddenGroup = (group: string): string =>
    `<HideCustomAction HideActionId="cmdkit.lab.Hide${group}" Location="Mscrm.Form.cmdkit_lab.MainTab.${group}" />`;

/** Changes to parts of Microsoft: a hidden button, another command and another rule behind buttons that stay. */
export const overrides = [
    '<HideCustomAction HideActionId="cmdkit.lab.HideDelete" Location="Mscrm.Form.cmdkit_lab.Delete" />',
    '<CommandDefinition Id="Mscrm.SavePrimary"><EnableRules /><DisplayRules /><Actions><JavaScriptFunction Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.hello" /></Actions></CommandDefinition>',
    '<EnableRule Id="Mscrm.CanWritePrimary"><CustomRule Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.canRun" /></EnableRule>',
];
