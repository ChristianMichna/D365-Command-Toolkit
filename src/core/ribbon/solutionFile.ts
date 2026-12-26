/**
 * The file that carries a ribbon into Dataverse: a tiny helper solution with one table and nothing of it but its ribbon, or with the ribbon of
 * the whole app. An import replaces the whole own ribbon and leaves everything else about the table alone.
 */
import { OWN_SOLUTIONS, packageFile, readPackage } from "../solutionPackage";
import { elementsOf, parseXml, withDescendants, writeXml, type XmlElement } from "../xml/xml";
import { ofRibbon } from "./modernParts";
import { partOf, type OwnRibbon } from "./ownRibbon";
import { changesBetween } from "./ribbonChanges";
import { isWholeApp, WHOLE_APP } from "./wholeApp";

/** The elements of a RibbonDiffXml that only hold parts. */
export const CONTAINERS = new Set([
    "RibbonDiffXml",
    "CustomActions",
    "Templates",
    "RibbonTemplates",
    "CommandDefinitions",
    "RuleDefinitions",
    "TabDisplayRules",
    "DisplayRules",
    "EnableRules",
    "LocLabels",
]);

function ribbonDiffXml(ribbon: OwnRibbon): string {
    const { parts } = ofRibbon(ribbon);
    const all = (...kinds: string[]) =>
        parts
            .filter(({ xml }) => kinds.includes(xml.name))
            .map(({ xml }) => writeXml(xml))
            .join("");
    return `<RibbonDiffXml>
<CustomActions>${all("CustomAction", "HideCustomAction")}</CustomActions>
<Templates><RibbonTemplates Id="Mscrm.Templates">${all("GroupTemplate")}</RibbonTemplates></Templates>
<CommandDefinitions>${all("CommandDefinition")}</CommandDefinitions>
<RuleDefinitions>
<TabDisplayRules>${all("TabDisplayRule")}</TabDisplayRules>
<DisplayRules>${all("DisplayRule")}</DisplayRules>
<EnableRules>${all("EnableRule")}</EnableRules>
</RuleDefinitions>
<LocLabels>${all("LocLabel")}</LocLabels>
</RibbonDiffXml>`;
}

/** The whole ribbon as one element. Dataverse keeps modern commands apart from it. */
export const ribbonXml = (ribbon: OwnRibbon) => parseXml(ribbonDiffXml(ribbon));

const entity = (table: string, ribbon: string) => `<Entities>
<Entity>
<Name LocalizedName="" OriginalName="">${table}</Name>
<EntityInfo><entity Name="${table}" unmodified="1"><attributes /></entity></EntityInfo>
${ribbon}
</Entity>
</Entities>`;

const solutionFile = (table: string, ribbon: string) =>
    packageFile({
        name: OWN_SOLUTIONS.transport,
        title: "Command Toolkit (helper)",
        version: 1,
        isManaged: false,
        ...(isWholeApp(table)
            ? { component: '<RootComponent type="50" schemaName=":RibbonDiffXml" behavior="0" />', content: `<Entities />${ribbon}` }
            : // Behavior 2 means: only the table itself, without its columns, forms and settings.
              { component: `<RootComponent type="1" schemaName="${table}" behavior="2" />`, content: entity(table, ribbon) }),
    });

/** The import file for a ribbon, in Base64. Throws when reading it again does not give exactly the same ribbon. */
export function ribbonFile(ribbon: OwnRibbon): string {
    const file = solutionFile(ribbon.table, ribbonDiffXml(ribbon));
    const { ribbon: inFile } = readFile(file);
    if (!inFile || changesBetween(inFile, ofRibbon(ribbon)).length) throw new Error("The import file does not hold exactly the ribbon.");
    return file;
}

/** The import file for a table without a word about its ribbon. It changes nothing. */
export const emptyFile = (table: string) => solutionFile(table, "");

/** Reads an import file again. The ribbon is null when the file does not mention it. */
export function readFile(file: string): { table: string; ribbon: OwnRibbon | null } {
    const { content } = readPackage(file);
    const ribbonIn = (element: XmlElement) => elementsOf(element).find((child) => child.name === "RibbonDiffXml");
    const entity = withDescendants(content).find((element) => element.name === "Entity");
    const table = entity ? withDescendants(entity).find((element) => element.name === "entity")?.attributes.Name : ribbonIn(content) && WHOLE_APP.name;
    if (!table) throw new Error("The file holds no table.");
    const partsIn = (element: XmlElement): XmlElement[] => (CONTAINERS.has(element.name) ? elementsOf(element).flatMap(partsIn) : [element]);
    const ribbon = ribbonIn(entity ?? content);
    return { table, ribbon: ribbon ? { table, parts: partsIn(ribbon).map(partOf) } : null };
}
