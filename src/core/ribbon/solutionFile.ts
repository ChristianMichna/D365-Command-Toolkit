/**
 * The file that carries a ribbon into Dataverse: a tiny helper solution with one table and nothing of it but its ribbon.
 * An import replaces the whole own ribbon of the table and leaves everything else about the table alone.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { elementsOf, parseXml, withDescendants, writeXml, type XmlElement } from "../xml/xml";
import { partOf, type OwnRibbon } from "./ownRibbon";
import { changesBetween } from "./ribbonChanges";

const MANIFEST = "solution.xml";
const CONTENT = "customizations.xml";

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

function ribbonDiffXml({ parts }: OwnRibbon): string {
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

/** The whole ribbon as one element. */
export const ribbonXml = (ribbon: OwnRibbon) => parseXml(ribbonDiffXml(ribbon));

/** Behavior 2 means: only the table itself, without its columns, forms and settings. */
const manifest = (table: string) => `<ImportExportXml version="9.2" SolutionPackageVersion="9.2" languagecode="1033" generatedBy="CrmLive">
<SolutionManifest>
<UniqueName>cmdkit_transport</UniqueName>
<LocalizedNames><LocalizedName description="Command Toolkit (helper)" languagecode="1033" /></LocalizedNames>
<Descriptions />
<Version>1.0.0.0</Version>
<Managed>0</Managed>
<Publisher>
<UniqueName>cmdkit</UniqueName>
<LocalizedNames><LocalizedName description="Command Toolkit" languagecode="1033" /></LocalizedNames>
<Descriptions />
<EMailAddress />
<SupportingWebsiteUrl />
<CustomizationPrefix>cmdkit</CustomizationPrefix>
<CustomizationOptionValuePrefix>47110</CustomizationOptionValuePrefix>
<Addresses />
</Publisher>
<RootComponents><RootComponent type="1" schemaName="${table}" behavior="2" /></RootComponents>
<MissingDependencies />
</SolutionManifest>
</ImportExportXml>`;

const customizations = (table: string, ribbon: string) => `<ImportExportXml xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<Entities>
<Entity>
<Name LocalizedName="" OriginalName="">${table}</Name>
<EntityInfo><entity Name="${table}" unmodified="1"><attributes /></entity></EntityInfo>
${ribbon}
</Entity>
</Entities>
<Roles /><Workflows /><FieldSecurityProfiles /><Templates /><EntityMaps /><EntityRelationships /><OrganizationSettings /><optionsets />
<CustomControls /><EntityDataProviders /><Languages><Language>1033</Language></Languages>
</ImportExportXml>`;

const CONTENT_TYPES = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/octet-stream" /></Types>`;

function solutionFile(table: string, ribbon: string): string {
    const files = { [MANIFEST]: manifest(table), [CONTENT]: customizations(table, ribbon), "[Content_Types].xml": CONTENT_TYPES };
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
    return btoa(strFromU8(zip, true));
}

/** The import file for a ribbon, in Base64. Throws when reading it again does not give exactly the same ribbon. */
export function ribbonFile(ribbon: OwnRibbon): string {
    const file = solutionFile(ribbon.table, ribbonDiffXml(ribbon));
    const { ribbon: inFile } = readFile(file);
    if (!inFile || changesBetween(inFile, ribbon).length) throw new Error("The import file does not hold exactly the ribbon.");
    return file;
}

/** The import file for a table without a word about its ribbon. It changes nothing. */
export const emptyFile = (table: string) => solutionFile(table, "");

/** Reads an import file again. The ribbon is null when the file does not mention it. */
export function readFile(file: string): { table: string; ribbon: OwnRibbon | null } {
    const content = unzipSync(strToU8(atob(file), true))[CONTENT];
    if (!content) throw new Error(`The file holds no ${CONTENT}.`);
    const entity = withDescendants(parseXml(strFromU8(content))).find((element) => element.name === "Entity");
    const table = entity && withDescendants(entity).find((element) => element.name === "entity")?.attributes.Name;
    if (!table) throw new Error("The file holds no table.");
    const partsIn = (element: XmlElement): XmlElement[] => (CONTAINERS.has(element.name) ? elementsOf(element).flatMap(partsIn) : [element]);
    const ribbon = elementsOf(entity).find((element) => element.name === "RibbonDiffXml");
    return { table, ribbon: ribbon ? { table, parts: partsIn(ribbon).map(partOf) } : null };
}
