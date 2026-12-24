/**
 * The writing side of the in-memory Dataverse. It behaves the way it was measured on a real environment: an import takes
 * broken ribbons without a word, nothing shows before the publish, and the app keeps its old copy until the next import.
 */
import type { DataverseActions } from "../../core/ports";
import type { AppMetadata } from "../../core/ribbon/appBar";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { readFile } from "../../core/ribbon/solutionFile";
import { elementsOf, parseXml, writeXml, type XmlElement } from "../../core/xml/xml";
import { redrawBar } from "./fakeApp";
import type { FakeWorld } from "./fakeDataverseClient";

/** The tables behind a ribbon, with their columns for the id and for the XML. */
const TABLES = { ribbondiffs: ["diffid", "rdx"], ribboncommands: ["command", "commanddefinition"], ribbonrules: ["ruleid", "ruledefinition"] } as const;
const RULE_TYPES: Record<string, number> = { EnableRule: 1, DisplayRule: 2, TabDisplayRule: 3 };
const tableOf = ({ name }: XmlElement) => (name === "CommandDefinition" ? "ribboncommands" : name in RULE_TYPES ? "ribbonrules" : "ribbondiffs");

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

export function createFakeDataverseActions(world: FakeWorld): DataverseActions {
    const isOwn = (table: string) => (row: Record<string, unknown>) => row.entity === table && !row.ismanaged;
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
                .map(({ id, xml }) => ({ ismanaged: false, entity: table, [idColumn]: id, [xmlColumn]: writeXml(xml), ruletype: RULE_TYPES[xml.name] }));
            world.tables[set] = [...(world.tables[set] ?? []).filter((row) => !isOwn(table)(row)), ...rows];
        }
    };

    const original = structuredClone(world.bars) as Record<string, AppMetadata>;
    const ownIds = new Set(world.tables.ribbondiffs?.filter((row) => !row.ismanaged).map((row) => row.diffid));
    for (const bar of Object.values(original)) bar.Labels = bar.Labels?.filter((label) => !ownIds.has(label.LabelColumnName));
    const unpublished = new Map<string, OwnRibbon>();
    /** The ribbon each table had when the app last made its copy. */
    const inApp = new Map<string, OwnRibbon>();

    const actions: Record<string, (parameters: Record<string, unknown>) => void> = {
        ImportSolution({ CustomizationFile, ImportJobId }) {
            if (!ImportJobId) throw new Error("The missing parameters are: ImportJobId.");
            const { table, ribbon } = readFile(String(CustomizationFile));
            const published = publishedRibbon(table);
            const copied = inApp.get(table) ?? published;
            if (world.appRefreshes) {
                for (const [name, bar] of Object.entries(world.bars)) redrawBar(bar as AppMetadata, original[name] ?? {}, copied, published);
                inApp.set(table, published);
            } else inApp.set(table, copied);
            if (ribbon) unpublished.set(table, withOldTitles(ribbon, published, unpublished.get(table) ?? published));
        },
        PublishXml({ ParameterXml }) {
            for (const [table, ribbon] of unpublished) {
                if (!String(ParameterXml).includes(`<entity>${table}</entity>`)) continue;
                store(ribbon);
                unpublished.delete(table);
            }
        },
    };
    return {
        execute: (name, parameters) =>
            Promise.resolve().then(() => {
                const action = actions[name];
                if (!action) throw new Error(`The fake does not know the action ${name}.`);
                return action(parameters);
            }),
    };
}
