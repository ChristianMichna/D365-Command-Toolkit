/** The file format in which Dataverse takes solutions. The tool only ever sends tiny ones of its own. */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { messageOf, ProblemError } from "./errors";
import type { DataverseActions, DataverseRemover } from "./ports";
import { parseXml, type XmlElement } from "./xml/xml";

const MANIFEST = "solution.xml";
const CONTENT = "customizations.xml";

/** What the tool brings along: the page that opens the app, and the solution that carries a ribbon into the environment. */
export const OWN_SOLUTIONS = { page: "cmdkit_open", transport: "cmdkit_transport" } as const;

interface SolutionPackage {
    name: (typeof OWN_SOLUTIONS)[keyof typeof OWN_SOLUTIONS];
    title: string;
    /** The first of the four numbers Dataverse wants. */
    version: number;
    /** A managed solution takes everything it has brought along with it when somebody deletes it. */
    isManaged: boolean;
    /** The entry of what it holds, and the definition of that. */
    component: string;
    content: string;
    /** Further files by their path. */
    files?: Record<string, string>;
}

const manifest = ({
    name,
    title,
    version,
    isManaged,
    component,
}: SolutionPackage) => `<ImportExportXml version="9.2" SolutionPackageVersion="9.2" languagecode="1033" generatedBy="CrmLive">
<SolutionManifest>
<UniqueName>${name}</UniqueName>
<LocalizedNames><LocalizedName description="${title}" languagecode="1033" /></LocalizedNames>
<Descriptions />
<Version>${version}.0.0.0</Version>
<Managed>${isManaged ? 1 : 0}</Managed>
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
<RootComponents>${component}</RootComponents>
<MissingDependencies />
</SolutionManifest>
</ImportExportXml>`;

const customizations = (content: string) => `<ImportExportXml xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
${content}
<Roles /><Workflows /><FieldSecurityProfiles /><Templates /><EntityMaps /><EntityRelationships /><OrganizationSettings /><optionsets />
<CustomControls /><EntityDataProviders /><Languages><Language>1033</Language></Languages>
</ImportExportXml>`;

const CONTENT_TYPES = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/octet-stream" /><Default Extension="html" ContentType="application/octet-stream" /></Types>`;

/** The import file, in Base64. */
export function packageFile(solution: SolutionPackage): string {
    const files = { [MANIFEST]: manifest(solution), [CONTENT]: customizations(solution.content), ...solution.files, "[Content_Types].xml": CONTENT_TYPES };
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
    return btoa(strFromU8(zip, true));
}

/** Dataverse installs or removes one solution at a time. It refuses every other one with this code, before it has changed anything. */
const BUSY = "0x80071151";
const rejectAsBusy = (error: unknown): never => {
    const message = messageOf(error);
    throw message.includes(BUSY) ? new ProblemError("busy", message) : error;
};

export const importSolution = (actions: DataverseActions, file: string): Promise<unknown> =>
    actions
        .execute("ImportSolution", {
            CustomizationFile: file,
            ImportJobId: crypto.randomUUID(),
            OverwriteUnmanagedCustomizations: false,
            PublishWorkflows: false,
        })
        .catch(rejectAsBusy);

export const removeSolution = (remover: DataverseRemover, id: string): Promise<unknown> => remover.remove("solution", id).catch(rejectAsBusy);

export function readPackage(file: string): { manifest: XmlElement; content: XmlElement } {
    const files = unzipSync(strToU8(atob(file), true));
    const read = (name: string) => {
        const content = files[name];
        if (!content) throw new Error(`The file holds no ${name}.`);
        return parseXml(strFromU8(content));
    };
    return { manifest: read(MANIFEST), content: read(CONTENT) };
}
