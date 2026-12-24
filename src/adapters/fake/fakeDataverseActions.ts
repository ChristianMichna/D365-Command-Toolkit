/**
 * The writing side of the in-memory Dataverse. It behaves the way it was measured on a real environment: an import takes
 * broken ribbons without a word, nothing shows before the publish, and the app keeps its old copy until the next import.
 */
import type { DataverseActions } from "../../core/ports";
import type { AppMetadata } from "../../core/ribbon/appBar";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { readFile } from "../../core/ribbon/solutionFile";
import { parseXml, writeXml, type XmlElement } from "../../core/xml/xml";
import { redrawBar } from "./fakeApp";
import type { FakeWorld } from "./fakeDataverseClient";

/** The tables behind a ribbon, with their columns for the id and for the XML. */
const TABLES = { ribbondiffs: ["diffid", "rdx"], ribboncommands: ["command", "commanddefinition"], ribbonrules: ["ruleid", "ruledefinition"] } as const;
const RULE_TYPES: Record<string, number> = { EnableRule: 1, DisplayRule: 2, TabDisplayRule: 3 };
const tableOf = ({ name }: XmlElement) => (name === "CommandDefinition" ? "ribboncommands" : name in RULE_TYPES ? "ribbonrules" : "ribbondiffs");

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

    const unpublished = new Map<string, OwnRibbon>();
    /** The ribbon each table had when the app last made its copy. */
    const inApp = new Map<string, OwnRibbon>();

    const actions: Record<string, (parameters: Record<string, unknown>) => void> = {
        ImportSolution({ CustomizationFile, ImportJobId }) {
            if (!ImportJobId) throw new Error("The missing parameters are: ImportJobId.");
            const { table, ribbon } = readFile(String(CustomizationFile));
            const published = publishedRibbon(table);
            const copied = inApp.get(table) ?? published;
            if (world.appRefreshes) for (const bar of Object.values(world.bars)) redrawBar(bar as AppMetadata, copied, published);
            inApp.set(table, published);
            if (ribbon) unpublished.set(table, ribbon);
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
