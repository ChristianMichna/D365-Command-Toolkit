/**
 * Brings a ribbon into the environment and proves that it is there. Dataverse reports success for broken ribbons and for
 * changes the app never gets to see, so nothing it reports counts here: "published" means found in the environment and in the app. That the
 * table belongs to the solution is checked before anything is sent.
 */
import { messageOf, ProblemError, type Problem } from "../errors";
import type { DataverseActions, DataverseClient, DataverseRows } from "../ports";
import { importSolution } from "../solutionPackage";
import { addWholeApp, loadSolutions, loadTables } from "../solutions";
import { loadBars, proveInApp, type AppProof, type Before } from "./appProof";
import { checkRibbon, takenFromTables, type Finding } from "./check";
import type { History } from "./history";
import { ofRibbon } from "./modernParts";
import { missingInSolution, modernChanges, proveModernInApp } from "./modernProof";
import { requestsFor } from "./modernRequests";
import { loadOwnRibbon, loadSharedParts, type OwnRibbon } from "./ownRibbon";
import { changesBetween, withArrived, type PartName } from "./ribbonChanges";
import { emptyFile, ribbonFile } from "./solutionFile";
import { loadSurroundings } from "./surroundings";
import { stepBetween } from "./translations";
import { isWholeApp } from "./wholeApp";

/** "commands" are the modern ones. The three steps after it are left out when nothing else has changed. */
export type PublishStep = "check" | "backup" | "commands" | "import" | "publish" | "refresh" | "prove";
/** From these on the environment may change. */
export const isSending = (step: PublishStep): boolean => step === "commands" || step === "import";

export interface PublishRequest {
    /** The solution the user works in. */
    solutionId: string;
    /** The state the draft was made from. */
    base: OwnRibbon;
    draft: OwnRibbon;
    /** Drafts from the same base that were sent before without anybody knowing what became of them. */
    sent?: OwnRibbon[];
}

/** What was found after everything was sent. Null stands for a place that could not be read. */
export interface PublishProof {
    /** The parts that differ between the draft and what the environment holds now. */
    environment: PartName[] | null;
    /** The modern commands and rules the solution does not hold. What belongs to the ribbon is part of the table. */
    solution: PartName[] | null;
    app: AppProof | null;
    /** Why a place could not be read. */
    errors: string[];
}

/**
 * "proven": every change was found. "notVisible": nothing is missing, but the data of the app does not show some changes,
 * or there was none to look for because nobody knows of another state the app may have shown.
 * "missing": a change was not found, or a place could not be read. Only the first one is a success without a remark.
 */
export function verdictOf({ environment, solution, app }: PublishProof): "proven" | "notVisible" | "missing" {
    if (!environment || environment.length || !solution || solution.length || !app || app.missing.length) return "missing";
    return app.unseen.length || app.isRepeat ? "notVisible" : "proven";
}

export type PublishResult =
    /** The draft has errors. Nothing was sent. */
    | { kind: "blocked"; findings: Finding[] }
    /** The table, which carries the ribbon, is not part of the solution. Nothing was sent. */
    | { kind: "notInSolution" }
    /**
     * Somebody else has published since the draft was begun. Nothing was sent. `base` is the state the draft was made from, with everything
     * of the own drafts that has arrived, so the rest of the difference comes from somebody else.
     */
    | { kind: "conflict"; current: OwnRibbon; base: OwnRibbon }
    /** Before the import nothing has changed. After it, the environment may hold a part of the way. `problem`: what the window can explain. */
    | { kind: "failed"; step: PublishStep; message: string; problem: Problem | null }
    | { kind: "written"; proof: PublishProof };

interface Tools {
    client: DataverseClient;
    actions: DataverseActions & DataverseRows;
    history: History;
    wait: (milliseconds: number) => Promise<unknown>;
    onStep: (step: PublishStep) => void;
}

/** The pauses before each new look at a proof. */
const PAUSES = [2_000, 4_000, 6_000, 6_000, 6_000, 6_000];
/** Before one more look when the last one was the first that missed nothing. */
const LAST_PAUSE = 4_000;
/** How often each look asks the app at once. After about every second publish one server showed an old text for 15 to 20 seconds, in every fifth answer. */
const ANSWERS = 6;

const isSame = (a: OwnRibbon, b: OwnRibbon) => !changesBetween(a, b).length;

const isSameModern = (a: OwnRibbon, b: OwnRibbon) => !modernChanges(a, b).length;
/** The parts of a draft that are not the same in the environment. */
const differentIn = (stored: OwnRibbon, draft: OwnRibbon): PartName[] => [
    ...changesBetween(ofRibbon(draft), ofRibbon(stored)).map((change) => change.part),
    ...modernChanges(draft, stored),
];

/** What a publish has sent, and what is known from before. */
interface Sent {
    draft: OwnRibbon;
    base: OwnRibbon;
    solutionId: string;
    /** Null when the ribbon itself was not sent, because only modern commands have changed. */
    ribbon: Before | null;
    mayShow: OwnRibbon[];
}

/** Both proofs as one. */
const together = (ribbon: AppProof | null, modern: AppProof): AppProof => {
    if (!ribbon) return modern;
    const missing = [...ribbon.missing, ...modern.missing];
    return { missing, unseen: missing.length ? [] : [...ribbon.unseen, ...modern.unseen], isRepeat: ribbon.isRepeat && modern.isRepeat };
};

/** One look at every place. It is settled when nothing is missing and all answers of the app tell the same. */
async function prove(client: DataverseClient, { draft, base, solutionId, ribbon, mayShow }: Sent): Promise<{ proof: PublishProof; isSettled: boolean }> {
    const ribbonInApp = async () => ribbon && proveInApp(client, ofRibbon(draft), ribbon);
    const inApp = async () => together(...(await Promise.all([ribbonInApp(), proveModernInApp(client, draft, mayShow)])));
    // A look that fails proves nothing. It must not hide what the others found.
    const [stored, solution, app] = await Promise.allSettled([
        loadOwnRibbon(client, draft.table),
        missingInSolution(client, { before: base, after: draft }, solutionId),
        Promise.all(Array.from({ length: ANSWERS }, inApp)),
    ]);
    // The user may get any of the answers, so the least advanced one counts.
    const answers = app.status === "fulfilled" ? app.value : [];
    const [worst] = [...answers].sort((a, b) => b.missing.length - a.missing.length || b.unseen.length - a.unseen.length);
    const proof = {
        environment: stored.status === "fulfilled" ? differentIn(stored.value, draft) : null,
        solution: solution.status === "fulfilled" ? solution.value : null,
        app: worst ?? null,
        errors: [stored, solution, app].flatMap((look) => (look.status === "rejected" ? [messageOf(look.reason)] : [])),
    };
    return { proof, isSettled: verdictOf(proof) !== "missing" && answers.every(({ unseen }) => unseen.length === worst?.unseen.length) };
}

export async function publishRibbon({ client, actions, history, wait, onStep }: Tools, request: PublishRequest): Promise<PublishResult> {
    const { solutionId, base, draft, sent = [] } = request;
    const { table } = draft;
    let step: PublishStep = "check";
    const begin = (next: PublishStep) => {
        step = next;
        onStep(next);
    };
    const importFile = (file: string) => importSolution(actions, file);
    const target = isWholeApp(table) ? "<ribbons><ribbon></ribbon></ribbons>" : `<entities><entity>${table}</entity></entities>`;
    const publishTable = () => actions.execute("PublishXml", { ParameterXml: `<importexportxml>${target}</importexportxml>` });

    try {
        begin("check");
        if (base.table !== table) throw new Error(`The draft is for ${table}, but was made from ${base.table}.`);
        const [surroundings, solutions, tables, sharedParts, bars] = await Promise.all([
            loadSurroundings(client, draft),
            loadSolutions(client),
            loadTables(client, solutionId),
            loadSharedParts(client, table),
            loadBars(client, table).catch(() => null),
        ]);
        const findings = checkRibbon(draft, surroundings, base).filter((finding) => finding.blocks);
        if (findings.length) return { kind: "blocked", findings };
        const solution = solutions.find(({ id }) => id === solutionId);
        if (!solution || !(isWholeApp(table) || tables.some(({ name }) => name === table))) return { kind: "notInSolution" };
        const file = ribbonFile(draft);
        const current = await loadOwnRibbon(client, table);
        // The ribbon and the modern commands arrive one after the other, so a publish that broke off may have brought only the latter.
        const isThere = (state: OwnRibbon | null) => state !== null && isSame(ofRibbon(current), ofRibbon(state));
        const areCommandsKnown = [base, draft, ...sent].some((state) => isSameModern(current, state));
        // A publish that broke off may have left the draft there already, or the step before it. An earlier draft may have arrived late.
        const known = [base, draft, stepBetween(base, draft)].some(isThere);
        const start = known ? base : sent.flatMap((earlier) => [earlier, stepBetween(base, earlier), stepBetween(earlier, draft)]).find(isThere);
        if (!start || !areCommandsKnown) {
            const own = [...sent, draft].flatMap((each) => [stepBetween(base, each) ?? each, each]);
            return { kind: "conflict", current, base: own.reduce((from, each) => withArrived(from, each, current), base) };
        }
        // It may hold what an earlier draft has brought, and a table may use that by now.
        const taken = takenFromTables(current, draft, surroundings);
        if (taken.length) return { kind: "blocked", findings: taken };
        const between = stepBetween(start, draft);
        const fileBetween = between && ribbonFile(between);
        const requests = await requestsFor(client, { base, current, draft }, solution.name);
        const { transact } = actions;
        // Nothing of the rest is sent either. A part of the changes is worse than none.
        if (requests.length && !transact) throw new ProblemError("noTransactions", "The host cannot send several changes of rows as one.");

        // A solution holds the ribbon of a table with the table. This one is a component of its own.
        if (isWholeApp(table)) await addWholeApp(client, actions, solution);

        begin("backup");
        const { number, mayShow, isAfterFailure } = await history.begin(table, { base, current: isSame(current, draft) ? draft : start, between, draft });
        // The bars from the start only tell what was there before when the draft was never sent and nothing before it got lost.
        const oldBars = isSame(current, base) && !isSame(base, draft) && !isAfterFailure ? bars : null;

        // All of it or nothing. When Dataverse refuses, the ribbon stays as it is, too.
        if (requests.length && transact) {
            begin("commands");
            await transact(requests);
        }
        // Without another change the ribbon is only sent again when nobody knows whether the app shows it.
        const isRibbonSent = !requests.length || !isThere(draft) || isAfterFailure;
        if (isRibbonSent) {
            begin("import");
            if (fileBetween && isThere(start)) {
                await importFile(fileBetween);
                await publishTable();
            }
            await importFile(file);
            begin("publish");
            await publishTable();
            // The app keeps its old copy until the next import. For a table one without a ribbon will do, so it changes nothing else.
            begin("refresh");
            await importFile(isWholeApp(table) ? file : emptyFile(table));
        }

        begin("prove");
        const ribbon = isRibbonSent ? { mayShow: mayShow.map(ofRibbon), oldBars, sharedParts } : null;
        const look = () => prove(client, { draft, base, solutionId, ribbon, mayShow });
        // The servers of Dataverse take a new state up one after the other. So one look may see the new one and the user still the
        // old one, or the other way around. Only two settled looks in a row count.
        let { proof, isSettled } = await look();
        const isConfirmedAfter = async (pause: number) => {
            const [wasSettled, verdictBefore] = [isSettled, verdictOf(proof)];
            await wait(pause);
            ({ proof, isSettled } = await look());
            return wasSettled && isSettled && verdictOf(proof) === verdictBefore;
        };
        let isConfirmed = false;
        for (const pause of PAUSES) isConfirmed ||= await isConfirmedAfter(pause);
        if (!isConfirmed && isSettled) isConfirmed = await isConfirmedAfter(LAST_PAUSE);
        const verdict = verdictOf(proof);
        // Without a note the version stays open, which is the careful side. The publish itself is done.
        if (verdict === "missing" || (isConfirmed && !(verdict === "notVisible" && proof.app?.isRepeat)))
            await history.finish(table, number, verdict).catch(() => undefined);
        return { kind: "written", proof };
    } catch (error) {
        return { kind: "failed", step, message: messageOf(error), problem: error instanceof ProblemError ? error.problem : null };
    }
}
