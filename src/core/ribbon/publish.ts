/**
 * Brings a ribbon into the environment and proves that it is there. Dataverse reports success for broken ribbons and for
 * changes the app never gets to see, so nothing it reports counts here: "published" means found in all three places.
 */
import { messageOf } from "../errors";
import type { DataverseActions, DataverseClient } from "../ports";
import { loadTables, type Table } from "../solutions";
import { proveInApp, type AppProof } from "./appProof";
import { checkRibbon, type Finding } from "./check";
import { loadOwnRibbon, type OwnRibbon } from "./ownRibbon";
import { changesBetween, type PartName } from "./ribbonChanges";
import { emptyFile, readFile, ribbonFile } from "./solutionFile";
import { loadSurroundings } from "./surroundings";

export type PublishStep = "check" | "import" | "publish" | "refresh" | "prove";

export interface PublishRequest {
    /** The solution the user works in. */
    solutionId: string;
    table: Table;
    /** The state the draft was made from. */
    base: OwnRibbon;
    draft: OwnRibbon;
}

export interface PublishProof {
    /** The parts that differ between the draft and what the environment holds now. */
    environment: PartName[];
    /** Whether the table, which carries the ribbon, is part of the solution. */
    solution: boolean;
    app: AppProof;
}
export const isProven = ({ environment, solution, app }: PublishProof) => !environment.length && solution && !app.missing.length;

export type PublishResult =
    /** The draft has errors. Nothing was sent. */
    | { kind: "blocked"; findings: Finding[] }
    /** Somebody else has published since the draft was begun. Nothing was sent. */
    | { kind: "conflict"; current: OwnRibbon }
    | { kind: "failed"; step: PublishStep; message: string }
    | { kind: "written"; proof: PublishProof };

interface Tools {
    client: DataverseClient;
    actions: DataverseActions;
    wait: (milliseconds: number) => Promise<unknown>;
    onStep: (step: PublishStep) => void;
}

/** The pauses before each new look at a proof that is still missing. */
const PAUSES = [2_000, 4_000, 8_000, 16_000];

const isSame = (a: OwnRibbon, b: OwnRibbon) => !changesBetween(a, b).length;

async function prove(client: DataverseClient, { solutionId, table, draft }: PublishRequest, before: OwnRibbon): Promise<PublishProof> {
    const [stored, tables, app] = await Promise.all([loadOwnRibbon(client, table.name), loadTables(client, solutionId), proveInApp(client, before, draft)]);
    return { environment: changesBetween(draft, stored).map((change) => change.part), solution: tables.some(({ name }) => name === table.name), app };
}

export async function publishRibbon({ client, actions, wait, onStep }: Tools, request: PublishRequest): Promise<PublishResult> {
    const { base, draft } = request;
    const table = draft.table;
    let step: PublishStep = "check";
    const begin = (next: PublishStep) => {
        step = next;
        onStep(next);
    };
    const importFile = (file: string) =>
        actions.execute("ImportSolution", {
            CustomizationFile: file,
            ImportJobId: crypto.randomUUID(),
            OverwriteUnmanagedCustomizations: false,
            PublishWorkflows: false,
        });

    try {
        begin("check");
        const findings = checkRibbon(draft, await loadSurroundings(client, draft)).filter((finding) => finding.blocks);
        if (findings.length) return { kind: "blocked", findings };
        const file = ribbonFile(draft);
        const { ribbon } = readFile(file);
        if (!ribbon || !isSame(ribbon, draft)) throw new Error("The import file does not hold exactly the draft.");
        const current = await loadOwnRibbon(client, table);
        // The draft itself may be there already, from a publish that broke off on its way to the app.
        if (!isSame(current, base) && !isSame(current, draft)) return { kind: "conflict", current };

        begin("import");
        await importFile(file);
        begin("publish");
        await actions.execute("PublishXml", { ParameterXml: `<importexportxml><entities><entity>${table}</entity></entities></importexportxml>` });
        // The app keeps its old copy until the next import. This one holds no ribbon, so it changes nothing else.
        begin("refresh");
        await importFile(emptyFile(table));

        begin("prove");
        let proof = await prove(client, request, base);
        for (const pause of PAUSES) {
            if (isProven(proof)) break;
            await wait(pause);
            proof = await prove(client, request, base);
        }
        return { kind: "written", proof };
    } catch (error) {
        return { kind: "failed", step, message: messageOf(error) };
    }
}
