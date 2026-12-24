/** Publishes to the in-memory lab environment, the way the window does it. */
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseActions, DataverseClient, LocalStore } from "../../src/core/ports";
import { everyControl, loadAppBar } from "../../src/core/ribbon/appBar";
import { createHistory } from "../../src/core/ribbon/history";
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

/** Keeps what it gets as text, like the host does. */
export function memoryStore(): LocalStore {
    const kept = new Map<string, string>();
    return {
        get: (key) => Promise.resolve(JSON.parse(kept.get(key) ?? "null")),
        set: (key, value) => Promise.resolve(void kept.set(key, JSON.stringify(value))),
    };
}

export interface Circumstances {
    /** What was published before, when the app still made new copies. */
    earlier?: Change;
    /** What happens after the draft was made. */
    meddle?: (world: FakeWorld) => void;
    store?: LocalStore;
    wrapActions?: (actions: DataverseActions) => DataverseActions;
    wrapClient?: (client: DataverseClient) => DataverseClient;
}

/** Publishes a changed copy of the lab ribbon. */
export async function publish(
    change: Change,
    { earlier, meddle, store = memoryStore(), wrapActions = (each) => each, wrapClient = (each) => each }: Circumstances = {},
) {
    const world = demoWorld();
    world.tables.ribbontabtocommandmaps!.push(
        OLD_PLACE,
        CLOSE,
        EXPORT_MENU,
        { ...EXPORT_MENU, controlid: EXPORT_MENU.controlid.replace(".Controls", "") },
        DELETE_MENU,
    );
    const client = createFakeDataverseClient(world);
    const fake = createFakeDataverseActions(world);
    const history = createHistory(store, ADDRESS);
    const sent: string[] = [];
    const steps: PublishStep[] = [];
    let waited = 0;
    const solutionId = String(world.tables.solutions!.find((solution) => solution.uniquename === "cmdkit_lab")!.solutionid);
    const run = (base: OwnRibbon, draft: OwnRibbon) => {
        const recorded = {
            execute: (name: string, parameters: Record<string, unknown>) => {
                sent.push(name);
                return fake.execute(name, parameters);
            },
        };
        const wait = (ms: number) => Promise.resolve((waited += ms));
        const tools = { client: wrapClient(client), actions: wrapActions(recorded), history, wait, onStep: (step: PublishStep) => void steps.push(step) };
        return publishRibbon(tools, { solutionId, base, draft });
    };
    const stored = () => loadOwnRibbon(client, LAB.name);
    if (earlier) {
        const start = await stored();
        const { kind } = await publishRibbon(
            { client, actions: fake, history, wait: () => Promise.reject(new Error("The app did not follow.")), onStep: () => {} },
            { solutionId, base: start, draft: earlier(start) },
        );
        if (kind !== "written") throw new Error(kind);
    }
    const base = await stored();
    const draft = change(base);
    meddle?.(world);
    const result = await run(base, draft);
    const inApp = async () => new Map(everyControl(await loadAppBar(client, LAB, "form")).map((control) => [control.id, control]));
    /** Makes it another computer, which knows nothing of what was published before. */
    const forget = () => store.set(historyKey, null);
    return { result, base, draft, sent, steps, waited: () => waited, run, inApp, stored, history, forget, world };
}
export const PROVEN = { kind: "written", proof: { environment: [], app: { missing: [], unseen: [], isRepeat: false }, errors: [] } };

/** The proof of a publish and what it means. */
export const proofOf = ({ result }: { result: PublishResult }) => {
    if (result.kind !== "written") throw new Error(JSON.stringify(result));
    return { ...result.proof, verdict: verdictOf(result.proof) };
};
