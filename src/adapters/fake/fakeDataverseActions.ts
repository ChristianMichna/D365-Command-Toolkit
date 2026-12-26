/**
 * The writing side of the in-memory Dataverse. It behaves the way it was measured on a real environment: an import takes
 * broken ribbons without a word, nothing shows before the publish, and the app keeps its old copy until the next import.
 */
import type { DataverseRemover, DataverseRows, DataverseWriter } from "../../core/ports";
import type { AppMetadata } from "../../core/ribbon/appBar";
import { APP_CONTEXT } from "../../core/ribbon/location";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { readFile } from "../../core/ribbon/solutionFile";
import { readPackage } from "../../core/solutionPackage";
import { isWholeApp } from "../../core/ribbon/wholeApp";
import { elementsOf, parseXml, withDescendants, writeXml, type XmlElement } from "../../core/xml/xml";
import { redrawBar, untouched } from "./fakeApp";
import { transact } from "./fakeModern";
import { LAB_TABLE, type FakeWorld } from "./fakeDataverseClient";

/** The tables behind a ribbon, with their columns for the id and for the XML. */
const TABLES = { ribbondiffs: ["diffid", "rdx"], ribboncommands: ["command", "commanddefinition"], ribbonrules: ["ruleid", "ruledefinition"] } as const;
const RULE_TYPES: Record<string, number> = { EnableRule: 1, DisplayRule: 2, TabDisplayRule: 3 };
const tableOf = ({ name }: XmlElement) => (name === "CommandDefinition" ? "ribboncommands" : name in RULE_TYPES ? "ribbonrules" : "ribbondiffs");

const textOf = (element: XmlElement | undefined) => element?.children.map((child) => (child.kind === "text" ? child.text : "")).join("");

/** The titles of a text stay when an import does not mention them. A deleted text cannot come back before the next publish. */
function withOldTitles(ribbon: OwnRibbon, published: OwnRibbon, waiting: OwnRibbon): OwnRibbon {
    const titlesIn = (label: XmlElement) => elementsOf(label).flatMap(elementsOf);
    const labelIn = ({ parts }: OwnRibbon, id: string) => parts.find((part) => part.id === id && part.xml.name === "LocLabel")?.xml;
    const parts = ribbon.parts.map((part) => {
        const old = part.xml.name === "LocLabel" ? labelIn(waiting, part.id) : undefined;
        if (!old && labelIn(published, part.id) && part.xml.name === "LocLabel")
            throw new Error("Ribbons import: FAILURE: The component that you are trying to update has been deleted.");
        const languages = titlesIn(part.xml).map((title) => title.attributes.languagecode);
        const kept = old ? titlesIn(old).filter((title) => !languages.includes(title.attributes.languagecode)) : [];
        const children = [...titlesIn(part.xml), ...kept];
        const titles: XmlElement = { kind: "element", name: "Titles", attributes: {}, children };
        return kept.length ? { ...part, xml: { ...part.xml, children: [titles] } } : part;
    });
    return { ...ribbon, parts };
}

export function createFakeDataverseActions(world: FakeWorld): DataverseWriter & DataverseRows & DataverseRemover {
    const rowsOf = (set: string) => world.tables[set] ?? [];
    const entityOf = (table: string) => (isWholeApp(table) ? null : table);
    const isOwn = (table: string) => (row: Record<string, unknown>) => row.entity === entityOf(table) && !row.ismanaged;
    const publishedRibbon = (table: string): OwnRibbon => ({
        table,
        parts: Object.entries(TABLES).flatMap(([set, [id, xml]]) =>
            (world.tables[set] ?? []).filter(isOwn(table)).map((row) => ({ id: String(row[id]), xml: parseXml(String(row[xml])) })),
        ),
    });
    const store = ({ table, parts }: OwnRibbon) => {
        for (const [set, [idColumn, xmlColumn]] of Object.entries(TABLES)) {
            const rows = parts
                .filter(({ xml }) => tableOf(xml) === set)
                .map(({ id, xml }) => ({
                    ismanaged: false,
                    entity: entityOf(table),
                    [idColumn]: id,
                    [xmlColumn]: writeXml(xml),
                    ruletype: RULE_TYPES[xml.name],
                }));
            world.tables[set] = [...(world.tables[set] ?? []).filter((row) => !isOwn(table)(row)), ...rows];
        }
    };

    const recordings = Object.entries(structuredClone(world.bars)).map(([name, bar]) => ({
        name,
        bar: bar as AppMetadata,
        ribbon: publishedRibbon(LAB_TABLE),
    }));
    const unpublished = new Map<string, OwnRibbon>();

    const actions: Record<string, (parameters: Record<string, unknown>) => void> = {
        ImportSolution({ CustomizationFile, ImportJobId }) {
            if (!ImportJobId) throw new Error("The missing parameters are: ImportJobId.");
            const texts = withDescendants(readPackage(String(CustomizationFile)).manifest);
            const [name, version, isManaged] = ["UniqueName", "Version", "Managed"].map((tag) => textOf(texts.find((element) => element.name === tag)));
            const earlier = rowsOf("solutions").find(({ uniquename }) => uniquename === name);
            const solution = {
                solutionid: earlier?.solutionid ?? crypto.randomUUID(),
                uniquename: name,
                friendlyname: name,
                version,
                ismanaged: isManaged === "1",
                isvisible: true,
            };
            world.tables.solutions = [...rowsOf("solutions").filter((row) => row !== earlier), solution];
            if (solution.ismanaged) return;
            const { table, ribbon } = readFile(String(CustomizationFile));
            const published = publishedRibbon(table);
            if (ribbon) unpublished.set(table, withOldTitles(ribbon, published, unpublished.get(table) ?? published));
            const isLab = table === LAB_TABLE;
            const bars = isLab ? world.bars : (world.otherBars[table] ??= {});
            const before = isLab
                ? recordings
                : (isWholeApp(table) ? [APP_CONTEXT.top] : recordings.map(({ name }) => name)).map((name) => untouched(name, table));
            if (world.appRefreshes) for (const recording of before) bars[recording.name] = redrawBar(recording, published, world.userLanguage);
        },
        PublishXml({ ParameterXml }) {
            for (const [table, ribbon] of unpublished) {
                if (!String(ParameterXml).includes(isWholeApp(table) ? "<ribbon></ribbon>" : `<entity>${table}</entity>`)) continue;
                store(ribbon);
                unpublished.delete(table);
            }
        },
        AddSolutionComponent({ ComponentId, ComponentType, SolutionUniqueName, DoNotIncludeSubcomponents, IncludedComponentSettingsValues }) {
            const solution = world.tables.solutions?.find(({ uniquename }) => uniquename === SolutionUniqueName);
            if (!solution) throw new Error(`The solution ${String(SolutionUniqueName)} does not exist.`);
            const components = rowsOf("solutioncomponents");
            // 0 brings everything along, 1 leaves out the parts of a table, 2 also what its definition says.
            const rootcomponentbehavior = !DoNotIncludeSubcomponents ? 0 : IncludedComponentSettingsValues ? 2 : 1;
            if (components.some((row) => row._solutionid_value === solution.solutionid && row.objectid === ComponentId)) return;
            world.tables.solutioncomponents = [
                ...components,
                { _solutionid_value: solution.solutionid, componenttype: ComponentType, objectid: ComponentId, rootcomponentbehavior },
            ];
        },
    };
    const act = (name: string, parameters: Record<string, unknown>) => {
        const action = actions[name];
        if (!action) throw new Error(`The fake does not know the action ${name}.`);
        action(parameters);
    };
    /** Texts are compared without their case. */
    const isNamed = (name: unknown) => (row: Record<string, unknown>) => String(row.name).toLowerCase() === String(name).toLowerCase();
    return {
        create: (table, row) =>
            Promise.resolve().then(() => {
                if (table !== "webresource") throw new Error(`The fake cannot create a ${table}.`);
                const rows = rowsOf("webresourceset");
                if (rows.some(isNamed(row.name))) throw new Error("A webresource with the same name already exists. Use a different name.");
                if (!/^[\w.-]+(\/[\w.-]+)*$/.test(String(row.name)))
                    throw new Error("Web resource names may only include letters, numbers, periods, and nonconsecutive forward slash characters.");
                const webresourceid = crypto.randomUUID();
                world.tables.webresourceset = [...rows, { ...row, webresourceid, ishidden: { Value: false }, dependencyxml: null }];
                return webresourceid;
            }),
        remove: (table, id) =>
            Promise.resolve().then(() => {
                const rows = rowsOf("solutions");
                if (table !== "solution" || !rows.some(({ solutionid }) => solutionid === id)) throw new Error(`There is no ${table} ${id}.`);
                world.tables.solutions = rows.filter(({ solutionid }) => solutionid !== id);
            }),
        execute: (name, parameters) => Promise.resolve().then(() => act(name, parameters)),
        transact: (requests) => Promise.resolve().then(() => transact(world, requests, act)),
    };
}
