/** Publishes to the in-memory lab environment, the way the window does it. */
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseActions, DataverseClient, DataverseRows, LocalStore, RowRequest } from "../../src/core/ports";
import { everyControl } from "../../src/core/ribbon/appBar";
import { createHistory } from "../../src/core/ribbon/history";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { button, menu, withParts } from "./drafts";
import { publishRibbon, verdictOf, type PublishResult, type PublishStep } from "../../src/core/ribbon/publish";

export const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };
/** A place only the old client has. */
export const OLD_PLACE = { ismanaged: true, entity: null, controlid: "Mscrm.BasicHomeTab.Tools.Controls" };
/** A button of Microsoft on the form, in another group than the own ones. */
export const CLOSE = { ismanaged: true, entity: null, controlid: "Mscrm.Form.cmdkit_lab.Close" };
/** A menu of Microsoft in the view. */
export const EXPORT_MENU = { ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel.Controls" };
export const inExportMenu = button("own.Export", "Export")[0]!
    .replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", EXPORT_MENU.controlid)
    .replace("own.Export.Command", "cmdkit.lab.V1.Command")
    .replace("$LocLabels:own.Export.Label", "Export");
const hiddenExportMenu = '<HideCustomAction HideActionId="own.HideMenu" Location="Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel" />';
/** Microsoft's menu, added again in another group with the same ids. */
export const ownExportMenu = (list: string) =>
    menu("own.Moved", "A")
        .replace(/Location="[^"]*"/, 'Location="Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children"')
        .replace("own.Moved.Menu", list.replace(".Controls", ""))
        .replace("own.Moved.Controls", list)
        .replaceAll("cmdkit.lab.R1.Command", "cmdkit.lab.V1.Command");
export const DELETE_MENU = { ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.cmdkit_lab.DeleteMenu" };

/** What a publish sends its requests with. */
export type Actions = DataverseActions & DataverseRows;

export type Change = (ribbon: OwnRibbon) => OwnRibbon;

/** Moves Microsoft's menu, or puts one with other ids in its place. */
export const movingMenu: Change = (ribbon) => withParts(ribbon, hiddenExportMenu, ownExportMenu(EXPORT_MENU.controlid));
export const replacingMenu: Change = (ribbon) =>
    withParts(ribbon, ownExportMenu("own.List.Controls").replace(/Location="[^"]*"/, 'Location="Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel"'));

/** Names the action of a button from `drafts.ts`. */
export const action = (id: string) => ({ kind: "CustomAction", id: `${id}.CustomAction` });

const ADDRESS = "https://lab.example";
/** Where the history of the lab table is kept. */
export const historyKey = `history|${ADDRESS}|${LAB.name}`;

export interface Circumstances {
    /** What is different in the environment from the start. */
    setUp?: (world: FakeWorld) => void;
    /** What was published before, when the app still made new copies. */
    earlier?: Change;
    /** What happens after the draft was made. */
    meddle?: (world: FakeWorld) => void;
    store?: LocalStore;
    wrapActions?: (actions: Actions) => Actions;
    wrapClient?: (client: DataverseClient) => DataverseClient;
}

/** Publishes a changed copy of the lab ribbon. */
export async function publish(
    change: Change,
    { setUp, earlier, meddle, store = createFakeLocalStore(), wrapActions = (each) => each, wrapClient = (each) => each }: Circumstances = {},
) {
    const world = demoWorld();
    setUp?.(world);
    world.tables.ribbontabtocommandmaps!.push(OLD_PLACE, EXPORT_MENU);
    const client = createFakeDataverseClient(world);
    const fake = createFakeDataverseActions(world);
    const history = createHistory(store, ADDRESS);
    const sent: string[] = [];
    const rows: RowRequest[] = [];
    const steps: PublishStep[] = [];
    let waited = 0;
    const solutionId = String(world.tables.solutions!.find((solution) => solution.uniquename === "cmdkit_lab")!.solutionid);
    const run = (base: OwnRibbon, draft: OwnRibbon) => {
        const recorded = {
            execute: (name: string, parameters: Record<string, unknown>) => {
                sent.push(name);
                return fake.execute(name, parameters);
            },
            transact: (requests: RowRequest[]) => {
                sent.push("transaction");
                rows.push(...requests);
                return fake.transact!(requests);
            },
        };
        const wait = (ms: number) => Promise.resolve((waited += ms));
        const tools = { client: wrapClient(client), actions: wrapActions(recorded), history, wait, onStep: (step: PublishStep) => void steps.push(step) };
        return publishRibbon(tools, { solutionId, base, draft });
    };
    const stored = () => loadOwnRibbon(client, LAB.name);
    if (earlier) {
        const start = await stored();
        const tools = { client, actions: fake, history, wait: () => Promise.resolve(), onStep: () => {} };
        const before = await publishRibbon(tools, { solutionId, base: start, draft: earlier(start) });
        if (proofOf({ result: before }).verdict === "missing") throw new Error("The app did not follow.");
    }
    const base = await stored();
    const draft = change(base);
    meddle?.(world);
    const result = await run(base, draft);
    const inApp = async () => new Map(everyControl(await loadBar(client, LAB, "form")).map((control) => [control.id, control]));
    /** Makes it another computer, which knows nothing of what was published before. */
    const forget = () => store.set(historyKey, null);
    return { result, base, draft, sent, rows, steps, waited: () => waited, run, inApp, stored, history, forget, world };
}
export const PROVEN = { kind: "written", proof: { environment: [], solution: [], app: { missing: [], unseen: [], isRepeat: false }, errors: [] } };

/** The proof of a publish and what it means. */
export const proofOf = ({ result }: { result: PublishResult }) => {
    if (result.kind !== "written") throw new Error(JSON.stringify(result));
    return { ...result.proof, verdict: verdictOf(result.proof) };
};

/** What PPTB says when Dataverse is at work on another solution, measured 2026-12-25. */
export const BUSY =
    "Error invoking remote method 'dataverse.execute': Error: Dataverse execute failed: 0x80071151: Cannot start the requested operation [Import] because there is another [Uninstall] running at this moment.";
