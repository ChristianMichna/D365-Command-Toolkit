/** Changes to a ribbon, the way an editor would make them. */
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { parseXml, writeXml } from "../../src/core/xml/xml";

export function edited(ribbon: OwnRibbon, id: string, from: string, to: string): OwnRibbon {
    let count = 0;
    const parts = ribbon.parts.map((part) => {
        if (part.id !== id) return part;
        const before = writeXml(part.xml);
        const after = before.replace(new RegExp(from), to);
        if (after !== before) count++;
        return { id, xml: parseXml(after) };
    });
    if (count !== 1) throw new Error(`${count} changes of "${from}" in ${id}`);
    return { ...ribbon, parts };
}

/** Without every part whose id starts like this. */
export const without = (ribbon: OwnRibbon, start: string): OwnRibbon => ({ ...ribbon, parts: ribbon.parts.filter((part) => !part.id.startsWith(start)) });

export const withParts = (ribbon: OwnRibbon, ...xml: string[]): OwnRibbon => ({
    ...ribbon,
    parts: [...ribbon.parts, ...xml.map(parseXml).map((part) => ({ id: part.attributes.Id ?? "", xml: part }))],
});

/** The parts of a button on the form of the lab table that calls a function of the lab. */
export const button = (id: string, label: string): string[] => [
    `<CustomAction Id="${id}.CustomAction" Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children" Sequence="55"><CommandUIDefinition><Button Id="${id}.Button" Command="${id}.Command" LabelText="$LocLabels:${id}.Label" ToolTipTitle="${label}" TemplateAlias="o1" Sequence="55" ModernImage="Edit" /></CommandUIDefinition></CustomAction>`,
    `<CommandDefinition Id="${id}.Command"><EnableRules><EnableRule Id="${id}.Enable" /></EnableRules><DisplayRules /><Actions><JavaScriptFunction Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.hello"><CrmParameter Value="PrimaryControl" /><StringParameter Value="a &amp; b" /></JavaScriptFunction></Actions></CommandDefinition>`,
    `<EnableRule Id="${id}.Enable"><CustomRule Library="$webresource:cmdkit_/lab.js" FunctionName="cmdkit.canRun" Default="false" InvertResult="false"><CrmParameter Value="PrimaryControl" /></CustomRule></EnableRule>`,
    `<LocLabel Id="${id}.Label"><Titles><Title description="${label}" languagecode="1033" /></Titles></LocLabel>`,
];
