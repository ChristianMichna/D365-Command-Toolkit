/**
 * What the window shows of an environment: solutions, tables, and the ribbon of the open table. The own buttons and the
 * bar of the app load side by side, so the user works with the own buttons while the slower bar is on its way.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { messageOf, ProblemError, type Problem } from "../core/errors";
import { loadColumns, type Column } from "../core/columns";
import { loadLanguages, loadUserLanguage, type Languages } from "../core/languages";
import { loadApps, type App } from "../core/apps";
import type { DataverseClient } from "../core/ports";
import { checkRibbon, type Finding } from "../core/ribbon/check";
import { everyControl, loadOriginals, type AppBar, type BarContent } from "../core/ribbon/appBar";
import { withIcon } from "../core/ribbon/buttonIcons";
import {
    addButton,
    moveActionUp,
    removeAction,
    removeCondition,
    setAction,
    withCommandChanged,
    type ConditionName,
    type NewAction,
    type NewButton,
} from "../core/ribbon/commandEditing";
import { addCondition, changeCondition, makeCondition, type ConditionChange, type Demand } from "../core/ribbon/conditionEditing";
import { draftBar, lacksOriginals } from "../core/ribbon/draftBar";
import { setText, switchOn, textFrom, textsOf, type TextField } from "../core/ribbon/editing";
import { hide } from "../core/ribbon/hiding";
import { webResourceImage } from "../core/ribbon/icon";
import { belongsTo, type BarLocation } from "../core/ribbon/location";
import { loadBar } from "../core/ribbon/modernCommands";
import { ownButtons } from "../core/ribbon/ownButtons";
import { loadOwnRibbon, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { keepsChanges, moveAny, shownAgain, withoutOwnVersion, withOwnVersion, type Movable } from "../core/ribbon/movingOriginals";
import { deleteButton, isMenuOfModern, moveButton, setApp, withPartsOfOthers, type Place } from "../core/ribbon/placing";
import { carryOver, changesBetween } from "../core/ribbon/ribbonChanges";
import { referenceKey } from "../core/ribbon/references";
import { givenImage, type IconOwner } from "../core/ribbon/restyling";
import type { ButtonName } from "../core/ribbon/ribbonEdits";
import { loadSurroundings, lookedUpFor, type Surroundings } from "../core/ribbon/surroundings";
import { barsOf, isWholeApp } from "../core/ribbon/wholeApp";
import { loadFunctions, loadScripts } from "../core/scripts";
import { loadScreens, type Screens } from "../core/screens";
import { loadSolutions, loadTables, type Solution, type Table } from "../core/solutions";
import { loadIconNames, loadPictures, PICTURES_AT_ONCE, type Pictures } from "../core/webResources";
import type { DraftState } from "./draftStore";
import { TIME_LIMIT_MS, within } from "./within";

export type Loadable<T> =
    | { status: "idle" }
    | { status: "loading" }
    /** `outdated`: an earlier answer, shown while the current one loads. */
    | { status: "ready"; value: T; outdated?: true }
    | { status: "failed"; reason: Problem | "error"; message: string };

export const failureOf = (error: unknown): Extract<Loadable<never>, { status: "failed" }> => ({
    status: "failed",
    reason: error instanceof ProblemError ? error.problem : "error",
    message: messageOf(error),
});

/** What a query leads to. It never rejects. */
export const loaded = <T>(timeLimitMs: number, work: Promise<T>): Promise<Loadable<T>> =>
    within(timeLimitMs, work).then((value) => ({ status: "ready" as const, value }), failureOf);

/** Everything the store loads. */
interface Loaded {
    solutions: Solution[];
    tables: Table[];
    own: OwnRibbon;
    /** What is wrong with the own ribbon. */
    findings: Finding[];
    bar: AppBar;
    /** The names of all scripts a button can use. */
    scripts: string[];
    /** The functions of the script the user has asked for last. */
    functions: string[];
    /** The columns of the open table a condition can ask for. */
    columns: Column[];
    /** The forms and views of the open table. */
    screens: Screens;
    /** The names of all pictures a button can use as its icon. */
    icons: string[];
    languages: Languages;
    /** The apps with the open table. */
    apps: App[];
}
type Slots = { [Slot in keyof Loaded]: Loadable<Loaded[Slot]> };

export interface RibbonState extends Slots {
    solution: Solution | null;
    table: Table | null;
    location: BarLocation;
    /** How the buttons look that the published ribbon hides, as far as another table knows. By place, and only once they are needed. */
    originals: Partial<Record<BarLocation, BarContent>>;
    /** The icons that are web resources. One that is not in here yet is on its way. */
    pictures: Pictures;
    /** What the user has changed at the own ribbon, or null. The oldest state comes first; the published one is `own`. */
    edits: { draft: OwnRibbon; past: OwnRibbon[] } | null;
    /** The draft an earlier window has left, until the user goes on with it. `isBehind`: others have published something that contradicts it. */
    restored: { /** ISO 8601. */ savedAt: string; isBehind: boolean } | null;
    /** What is around the ribbon of the open table. Null until it is known; before that, a command cannot change. */
    surroundings: Surroundings | null;
    loadSolutions(): Promise<unknown>;
    selectSolution(solution: Solution): Promise<unknown>;
    /** Opening the open table again reads it afresh. */
    openTable(table: Table, location: BarLocation): Promise<void>;
    /** The kept draft of the open table cannot be read, and the user goes on without it. */
    openWithoutDraft: () => Promise<void>;
    /** The solution has other tables now. */
    takeTables: (solution: Solution, tables: Table[]) => void;
    selectLocation: (location: BarLocation) => Promise<void>;
    /**
     * @param isTyping The user goes on at this text. All of it is one step, which ends with the first value that is not, or with a publish.
     * @param languages Those the user can choose from.
     */
    setText(button: ButtonName, field: TextField, value: string, isTyping?: boolean, languages?: string[]): void;
    /** @param image What the ribbon calls the icon. Null for none; a button of Microsoft then has its own one again. */
    setImage(button: IconOwner, image: string | null): void;
    /** Lets only one app show a new modern button. Null: every app. */
    setApp(button: ButtonName, app: App | null): void;
    /**
     * A picture is new in the environment. The button gets it, unless the user has chosen another icon meanwhile.
     * @param replaces The icon the button had when they chose the picture.
     */
    takePicture: (name: string, table: Table, button: IconOwner, replaces: string | null) => Promise<void>;
    /** To another place of the open bar or of a menu in it. One of Microsoft has no action. */
    moveButton(button: Pick<Movable, "id" | "action">, place: Place): void;
    /** The ribbon with a button at another place, or as it is when it cannot stand there. Null while the ribbon is not there. */
    withMoved(button: Pick<Movable, "id" | "action">, place: Place): OwnRibbon | null;
    /** Lets the texts, the conditions and the click of a button of Microsoft change. From then on it is an own version. */
    customize: (id: string) => void;
    /** The ribbon after that. Null when the tool cannot write the button, and while the ribbon is not there. */
    withCustomized: (id: string) => OwnRibbon | null;
    /** Brings a button of Microsoft back of which this ribbon has an own version, or hides it for everybody. */
    leaveOwnVersion(button: ButtonName, isShown: boolean): void;
    /** Whether a button that comes back this way keeps what the user has changed at it. */
    keepsChanges: (button: ButtonName) => boolean;
    deleteButton(button: ButtonName): void;
    /** Lets the app show a modern command somebody has switched off. */
    switchOn: (button: ButtonName) => void;
    /** Hides a button or menu entry of Microsoft or an installed solution for everybody, unless it belongs to another bar. */
    hide: (id: string) => void;
    showAgain: (id: string) => void;
    /** The ribbon with a hidden button again. Null for an entry that waits for the original of its menu, and while the ribbon is not there. */
    withShown(id: string): OwnRibbon | null;
    /**
     * Adds a button or a menu to the open bar, at the wanted place if that is possible.
     * @returns Its id, or null while it is not known which ids are taken.
     */
    addButton(label: string, place: Place | null, kind?: NewButton["kind"], isModern?: boolean): string | null;
    /** Lets a click do something, instead of what stands at that place or behind the last. The place counts from 0. */
    setAction(button: ButtonName, place: number, action: NewAction): void;
    removeAction(button: ButtonName, place: number): void;
    /** The app does one after the other, without waiting for the end of the one before. */
    moveActionUp(button: ButtonName, place: number): void;
    /** Gives a button a condition that is there already. */
    addCondition(button: ButtonName, condition: ConditionName): void;
    /**
     * Gives a button a new condition, or changes one it has.
     * @returns The condition the button has now, or null when nothing can change.
     */
    setCondition(button: ButtonName, demand: Demand, change?: ConditionChange): ConditionName | null;
    removeCondition(button: ButtonName, condition: ConditionName): void;
    loadScripts: () => Promise<unknown>;
    loadFunctions: (script: string) => Promise<unknown>;
    /** Reads the columns of the open table and where the users see them, unless they are known. */
    loadColumns: () => Promise<unknown>;
    /** Reads the languages of the environment and of the user, unless they are known. */
    loadLanguages: () => Promise<unknown>;
    /** Reads the apps with the open table, unless they are known. */
    loadApps: () => Promise<unknown>;
    loadIcons: () => Promise<unknown>;
    /** Loads pictures that are not known yet. */
    loadPictures: (names: string[]) => Promise<void>;
    undo(): void;
    /** Loads the icons another state of the ribbon needs. */
    loadPicturesOf: (ribbon: OwnRibbon) => Promise<void>;
    /** Puts another state in the place of the draft, such as the one before the last publish. Undo brings the draft back. */
    replaceDraft: (ribbon: OwnRibbon) => void;
    /** After a publish: from now on the published state is the one of the environment. What the user has changed since stays a draft. */
    settle: (table: Table, published: OwnRibbon) => void;
    /**
     * Takes the plan of an AI into the draft of the open table, as one step the user can undo.
     * @param from What the environment holds now, and the ribbon the plan starts from.
     * @returns False when the table is not there, or when the user has gone on from that ribbon meanwhile.
     */
    takePlan: (from: { published: OwnRibbon; ribbon: OwnRibbon }, draft: OwnRibbon) => boolean;
    /**
     * Somebody else has published: goes on from their state, with the own changes on top or without them.
     * @param states What the environment holds now, and the state from before with the own changes that have arrived.
     * @returns False when the changes do not fit on top. Then everything stays as it is.
     */
    startFrom: (table: Table, states: { base: OwnRibbon; current: OwnRibbon }, changes: "keep" | "drop") => boolean;
}

/** A ribbon as it was loaded, and what the user has changed at it. */
interface OpenRibbon {
    own: OwnRibbon;
    edits: RibbonState["edits"];
}

/** What is left to publish after a part of the way has been. */
function rebased({ own, edits }: OpenRibbon, published: OwnRibbon): RibbonState["edits"] {
    const draft = edits?.draft ?? own;
    if (!changesBetween(published, draft).length) return null;
    const past = edits?.past ?? [];
    // Undo ends at the published state.
    return { draft, past: [published, ...past.slice(past.lastIndexOf(published) + 1 || past.length)] };
}

/** The own ribbon with what the user has changed. Null while there is none. */
export const draftOf = ({ own, edits }: Pick<RibbonState, "own" | "edits">) => edits?.draft ?? (own.status === "ready" ? own.value : null);

const IDLE = { status: "idle" } as const;
const LOADING = { status: "loading" } as const;

interface RibbonHost {
    client: DataverseClient;
    /** Without one, the drafts end with the window. */
    drafts?: Pick<DraftState, "load" | "giveUp" | "keep">;
    timeLimitMs?: number;
}

export function createRibbonStore({ client, drafts, timeLimitMs = TIME_LIMIT_MS }: RibbonHost): StoreApi<RibbonState> {
    /**
     * Bars seen before, shown at once while the current one loads. They are always read again: nothing Dataverse
     * offers tells whether the app has a newer bar (its version number also rises while the content stays old).
     */
    const seenBars = new Map<string, { bar: AppBar; request: number }>();
    let barRequests = 0;
    const seenBar = (table: Table, location: BarLocation): Loadable<AppBar> => {
        const seen = seenBars.get(`${table.name}|${location}`);
        return seen ? { status: "ready", value: seen.bar, outdated: true } : LOADING;
    };

    /** The latest load of each slot. An older one that answers later is dropped. */
    const latest = new Map<keyof Loaded, symbol>();

    return createStore<RibbonState>((set, get) => {
        /** Loads into a slot; the caller has set what the slot shows until then. Tells whether this answer counted. */
        async function fill<Slot extends keyof Loaded>(slot: Slot, load: () => Promise<Loaded[Slot]>): Promise<boolean> {
            const ticket = Symbol(slot);
            latest.set(slot, ticket);
            let result: Loadable<Loaded[Slot]>;
            try {
                result = { status: "ready", value: await within(timeLimitMs, load()) };
            } catch (error) {
                result = failureOf(error);
            }
            if (latest.get(slot) !== ticket) return false;
            set({ [slot]: result } as Pick<Slots, Slot>);
            return true;
        }
        /** The same for what does not change while the table is open. */
        async function fillOnce<Slot extends keyof Loaded>(slot: Slot, load: () => Promise<Loaded[Slot]>): Promise<void> {
            const { status } = get()[slot];
            if (status === "loading" || status === "ready") return;
            set({ [slot]: LOADING } as Pick<Slots, Slot>);
            await fill(slot, load);
        }

        /** The pictures asked for since the table was opened. Opening it again reads them afresh. */
        let asked = new Set<string>();

        /**
         * Reads the pictures of the buttons and menu entries the user looks at. Own buttons without a known place are included, because the bar
         * may show them here.
         */
        async function showPictures(ribbon = draftOf(get())): Promise<void> {
            const { bar, location } = get();
            const ownHere = ribbon ? ownButtons(ribbon).filter((button) => (button.location ?? location) === location) : [];
            const shown = (ribbon && barWith(ribbon)) ?? (bar.status === "ready" ? bar.value : null);
            const icons = [...ownHere, ...(shown ? everyControl(shown) : [])].map((button) => button.icon);
            await loadPicturesNamed(icons.flatMap((icon) => (icon.kind === "webResource" ? [icon.name] : [])));
        }

        /** The bars asked for how hidden buttons look, since the table was opened. */
        let originalsAsked = new Set<BarLocation>();

        /** Without them the user sees the hidden buttons by their ids only, so a failure stops nothing. The next look tries again. */
        async function showOriginals(): Promise<void> {
            const { table, own, bar, location } = get();
            if (!table || own.status !== "ready" || bar.status !== "ready" || originalsAsked.has(location)) return;
            if (!lacksOriginals(bar.value, own.value)) return;
            const opening = originalsAsked;
            opening.add(location);
            try {
                const originals = await within(timeLimitMs, loadOriginals(client, table, location));
                if (opening !== originalsAsked) return;
                set((state) => ({ originals: { ...state.originals, [location]: originals } }));
                await showPictures();
            } catch {
                opening.delete(location);
            }
        }

        /** The bar with the changes of a draft. Null while there is none. */
        function barWith(draft: OwnRibbon): AppBar | null {
            const { own, bar, location, originals } = get();
            return own.status === "ready" && bar.status === "ready" ? draftBar(bar.value, own.value, draft, originals[location]) : null;
        }

        /** What a change of a button of Microsoft goes by. */
        function basis() {
            const { own, solution, surroundings, location, originals } = get();
            if (own.status !== "ready") return null;
            return { barOf: barWith, published: own.value, prefix: solution?.prefix ?? "", surroundings, originals: originals[location] };
        }

        async function loadPicturesNamed(wanted: string[]): Promise<void> {
            const names = [...new Set(wanted)].filter((name) => !asked.has(name));
            const opening = asked;
            names.forEach((name) => opening.add(name));
            /** Each group shows as soon as it is there. */
            async function load(group: string[]) {
                let pictures: Pictures;
                try {
                    pictures = await within(timeLimitMs, loadPictures(client, group));
                } catch {
                    // An icon is no reason to stop: the window marks the ones it does not have, and the next look tries again.
                    group.forEach((name) => opening.delete(name));
                    pictures = Object.fromEntries(group.map((name) => [name, get().pictures[name] ?? null]));
                }
                // When the table was opened again meanwhile, the newer request for the same picture counts.
                const current = Object.entries(pictures).filter(([name]) => opening === asked || !asked.has(name));
                set((state) => ({ pictures: { ...state.pictures, ...Object.fromEntries(current) } }));
            }
            const groups: string[][] = [];
            for (let start = 0; start < names.length; start += PICTURES_AT_ONCE) groups.push(names.slice(start, start + PICTURES_AT_ONCE));
            await Promise.all(groups.map(load));
        }

        /** The tables with changes nobody has published yet. They stay on the state they were made from; publishing compares it with the current one. */
        const open = new Map<string, OpenRibbon>();

        /** What was published when a kept draft was taken over that stays on an older state. It counts as soon as nothing is left of the draft. */
        const newer = new Map<string, OwnRibbon>();

        function setOpen(table: string, ribbon: OpenRibbon | null) {
            if (ribbon) open.set(table, ribbon);
            else open.delete(table);
            const { own: base, edits } = ribbon ?? {};
            drafts?.keep(table, base && edits && changesBetween(base, edits.draft).length ? { base, draft: edits.draft } : null);
        }

        /** What an earlier window has left, on top of what is published now. Where that does not fit it stays on its old state, and publishing asks. */
        async function restore(
            published: OwnRibbon,
        ): Promise<{ own: OwnRibbon; draft: OwnRibbon; from: NonNullable<RibbonState["restored"]>; newer?: OwnRibbon } | null> {
            const kept = await drafts?.load(published.table);
            if (!kept) return null;
            const { base, savedAt } = kept;
            const draft = carryOver(base, kept.draft, published);
            if (!draft) return { own: base, draft: kept.draft, from: { savedAt, isBehind: true }, newer: published };
            return { own: published, draft, from: { savedAt, isBehind: false } };
        }

        const fillOwn = async (table: Table) => {
            const kept = open.get(table.name);
            let left = null as Awaited<ReturnType<typeof restore>>;
            async function loadOwn() {
                const published = await loadOwnRibbon(client, table.name);
                left = await restore(published);
                return left?.own ?? published;
            }
            if (!(await fill("own", () => (kept ? Promise.resolve(kept.own) : loadOwn())))) return;
            if (left) {
                const { own, draft, from } = left;
                const edits = { draft, past: [own] };
                if (changesBetween(own, draft).length) {
                    open.set(table.name, { own, edits });
                    if (left.newer) newer.set(table.name, left.newer);
                    set({ edits, restored: from });
                } else {
                    // All of it has been published since.
                    setOpen(table.name, null);
                }
            }
            await Promise.all([showPictures(), showOriginals(), checkOwn()]);
        };

        /** What the surroundings were asked for by name. */
        let lookedUp = new Set<string>();

        async function checkOwn(): Promise<void> {
            const { own } = get();
            if (own.status !== "ready") return;
            set({ findings: LOADING });
            let loaded = null as Surroundings | null;
            let names = new Set<string>();
            const current = () => draftOf(get()) ?? own.value;
            const isNew = (name: string) => !names.has(name);
            const counted = await fill("findings", async () => {
                do {
                    names = new Set(lookedUpFor(current()));
                    loaded = await loadSurroundings(client, current());
                    // The user goes on working, and may have named something new meanwhile.
                } while (get().own === own && lookedUpFor(current()).some(isNew));
                return checkRibbon(current(), loaded, own.value);
            });
            // The user may have opened another table meanwhile.
            if (!counted || !loaded) return;
            lookedUp = names;
            set({ surroundings: loaded });
        }

        function showDraft(edits: RibbonState["edits"], isTyping = false) {
            const { table, own, findings, surroundings } = get();
            if (!table || own.status !== "ready") return;
            const current = newer.get(table.name);
            // A text on its way may look like the old one for a moment.
            if (current && !isTyping && !(edits && changesBetween(own.value, edits.draft).length)) {
                takeStored(table, current, () => null);
                return;
            }
            setOpen(table.name, edits && { own: own.value, edits });
            set({ edits, restored: null });
            // The check that is on its way will look at this draft.
            if (!surroundings || findings.status !== "ready") return;
            const ribbon = edits?.draft ?? own.value;
            if (lookedUpFor(ribbon).every((name) => lookedUp.has(name)))
                set({ findings: { status: "ready", value: checkRibbon(ribbon, surroundings, own.value) } });
            else void checkOwn();
        }

        function edit(change: (draft: OwnRibbon) => OwnRibbon) {
            const { edits } = get();
            const before = draftOf(get());
            const draft = before && change(before);
            if (draft && changesBetween(before, draft).length) showDraft({ draft, past: [...(edits?.past ?? []), before] });
            // Some changes bring buttons back, and a picture that did not load gets another try.
            void showPictures();
        }

        function withImage(draft: OwnRibbon, button: IconOwner, image: string | null): OwnRibbon {
            const { own, solution, surroundings } = get();
            return own.status === "ready" ? withIcon(draft, own.value, button, image, solution?.prefix ?? "", surroundings) : draft;
        }

        /** The text the user is typing, with the edits from before and those of the last letter. */
        let typing: { field: string; before: RibbonState["edits"]; after: RibbonState["edits"] } | null = null;

        /** What the tool has called the new buttons, by their ids. */
        const givenNames = new Map<string, string>();

        /** Every letter starts again from the state before the first one, so that nothing is left of the ones between. A publish that ends meanwhile makes a new start. */
        function typeText(button: ButtonName, field: TextField, value: string, isTyping: boolean, languages: string[]) {
            const { own, edits, surroundings } = get();
            const name = [button.action, button.id, field.attribute, field.language].join("|");
            const before = typing?.field === name && typing.after === edits ? typing.before : edits;
            const from = draftOf({ own, edits: before });
            if (!from) return;
            // The first name of a new button is for every language. Otherwise the one from the tool would stay in the others.
            const [label] = textsOf(from, button, "LabelText");
            const isUnnamed = field.attribute === "LabelText" && label?.language === null && label.text === givenNames.get(button.id);
            const target = isUnnamed ? { ...field, language: null } : field;
            // Without its last text a tooltip is taken away. The user who empties the field mostly wants to write another one.
            const draft = isTyping && !textFrom(value) ? from : setText(from, button, target, value, surroundings, languages);
            const after = changesBetween(from, draft).length ? { draft, past: [...(before?.past ?? []), from] } : before;
            if (after !== edits) showDraft(after, isTyping);
            typing = isTyping ? { field: name, before, after } : null;
        }

        /** For changes that depend on what others need. */
        function editKnowing(change: (draft: OwnRibbon, surroundings: Surroundings) => OwnRibbon) {
            const { surroundings } = get();
            if (surroundings) edit((draft) => change(draft, surroundings));
        }

        /** For changes of what the command of a button says. */
        function editCommand(button: ButtonName, change: (draft: OwnRibbon, prefix: string, surroundings: Surroundings) => OwnRibbon) {
            const { bar, solution } = get();
            const known = bar.status === "ready" ? bar.value.commands : {};
            const prefix = solution?.prefix ?? "";
            editKnowing((from, surroundings) =>
                withCommandChanged(from, button, { known, prefix, surroundings }, (draft) => change(draft, prefix, surroundings)),
            );
        }

        /** Another state is in the environment now, and `next` tells what becomes of the changes to the old one. */
        function takeStored(table: Table, stored: OwnRibbon, next: (kept: OpenRibbon) => RibbonState["edits"] | "stop"): boolean {
            const { table: opened, own, edits, location } = get();
            const isOpen = opened?.name === table.name;
            const kept = isOpen && own.status === "ready" ? { own: own.value, edits } : open.get(table.name);
            const left = kept ? next(kept) : null;
            if (left === "stop") return false;
            newer.delete(table.name);
            setOpen(table.name, left && { own: stored, edits: left });
            // The bars of the app belong to the old state.
            for (const place of barsOf(table.name)) seenBars.delete(`${table.name}|${place}`);
            if (!isOpen) return true;
            asked = new Set();
            set({ own: { status: "ready", value: stored }, edits: left, restored: null, bar: LOADING });
            latest.delete("own");
            void Promise.all([checkOwn(), fillBar(opened, location)]);
            return true;
        }

        const fillBar = async (table: Table, location: BarLocation) => {
            await fill("bar", async () => {
                const key = `${table.name}|${location}`;
                const request = ++barRequests;
                const bar = await loadBar(client, table, location);
                // Answers may overtake each other; the one asked for last counts.
                if (request > (seenBars.get(key)?.request ?? 0)) seenBars.set(key, { bar, request });
                return bar;
            });
            await Promise.all([showPictures(), showOriginals()]);
        };

        return {
            solutions: IDLE,
            solution: null,
            tables: IDLE,
            table: null,
            location: "form",
            pictures: {},
            originals: {},
            own: IDLE,
            findings: IDLE,
            bar: IDLE,
            scripts: IDLE,
            icons: IDLE,
            languages: IDLE,
            functions: IDLE,
            columns: IDLE,
            screens: IDLE,
            apps: IDLE,
            edits: null,
            restored: null,
            surroundings: null,
            loadSolutions() {
                set({ solutions: LOADING });
                return fill("solutions", () => loadSolutions(client));
            },
            selectSolution(solution) {
                // The open table belongs to the old solution. Its answers that are still on their way no longer count.
                latest.delete("own");
                latest.delete("findings");
                latest.delete("bar");
                latest.delete("columns");
                latest.delete("apps");
                latest.delete("screens");
                const closed = {
                    table: null,
                    own: IDLE,
                    findings: IDLE,
                    bar: IDLE,
                    columns: IDLE,
                    screens: IDLE,
                    apps: IDLE,
                    edits: null,
                    restored: null,
                    surroundings: null,
                };
                set({ solution, tables: LOADING, ...closed });
                return fill("tables", () => loadTables(client, solution.id));
            },
            takeTables(solution, tables) {
                if (get().solution?.id !== solution.id) return;
                latest.delete("tables");
                set({ tables: { status: "ready", value: tables } });
            },
            async openTable(table, location) {
                asked = new Set();
                originalsAsked = new Set();
                latest.delete("findings");
                latest.delete("columns");
                latest.delete("apps");
                latest.delete("screens");
                const kept = open.get(table.name);
                // Somebody who has taken every change back starts afresh.
                if (kept?.edits && !changesBetween(kept.own, kept.edits.draft).length) open.delete(table.name);
                const edits = open.get(table.name)?.edits ?? null;
                const fresh = { own: LOADING, findings: IDLE, columns: IDLE, screens: IDLE, apps: IDLE, originals: {}, restored: null, surroundings: null };
                set({ table, location, bar: seenBar(table, location), edits, ...fresh });
                await Promise.all([fillOwn(table), fillBar(table, location)]);
            },
            async selectLocation(location) {
                const { table } = get();
                set({ location, bar: table ? seenBar(table, location) : IDLE });
                if (table) await Promise.all([showPictures(), fillBar(table, location)]);
            },
            setText: (button, field, value, isTyping = false, languages = []) => typeText(button, field, value, isTyping, languages),
            setApp: (button, app) => edit((draft) => setApp(draft, button, app)),
            setImage(button, image) {
                edit((draft) => withImage(draft, button, image));
            },
            async takePicture(name, table, button, replaces) {
                // The ribbon may have named it before, when it was missing, and in another case.
                const missing = [...asked].filter((each) => each.toLowerCase() === name.toLowerCase());
                missing.forEach((each) => asked.delete(each));
                await Promise.all([get().loadIcons(), loadPicturesNamed([name, ...missing])]);
                // The user may be somewhere else by now.
                if (get().table?.name !== table.name) return;
                const wasLookedUp = lookedUp.delete(referenceKey({ what: "webResource", id: name }));
                const { edits, findings } = get();
                edit((draft) => (givenImage(draft, button) === replaces ? withImage(draft, button, webResourceImage(name)) : draft));
                // A check that is on its way may have asked for the picture too early. Otherwise an edit has started a new one.
                if (findings.status === "loading" || (wasLookedUp && get().edits === edits)) void checkOwn();
            },
            moveButton(button, place) {
                edit((draft) => get().withMoved(button, place) ?? draft);
            },
            withMoved(button, place) {
                const [draft, base] = [draftOf(get()), basis()];
                return draft && base && moveAny(draft, button, place, base);
            },
            customize: (id) => edit((draft) => get().withCustomized(id) ?? draft),
            withCustomized(id) {
                const [draft, base] = [draftOf(get()), basis()];
                return draft && base && withOwnVersion(draft, id, base);
            },
            leaveOwnVersion(button, isShown) {
                const base = basis();
                if (base) editKnowing((draft, surroundings) => withoutOwnVersion(draft, button, isShown, { ...base, surroundings }));
            },
            keepsChanges(button) {
                const [draft, base] = [draftOf(get()), basis()];
                return draft !== null && base !== null && keepsChanges(draft, button, base);
            },
            deleteButton: (button) => edit((draft) => deleteButton(draft, button, get().surroundings)),
            switchOn: (button) => edit((draft) => switchOn(draft, button)),
            hide(id) {
                const { own, location, solution, surroundings } = get();
                if (own.status === "ready" && belongsTo(id, location)) edit((draft) => hide(draft, own.value, id, solution?.prefix ?? "", surroundings));
            },
            showAgain: (id) => edit((draft) => get().withShown(id) ?? draft),
            withShown(id) {
                const [draft, base] = [draftOf(get()), basis()];
                return draft && base && shownAgain(draft, id, base);
            },
            addButton(label, place, kind = "button", isModern = false) {
                const { own, location, solution, surroundings } = get();
                const draft = draftOf(get());
                if (own.status !== "ready" || !draft || !surroundings) return null;
                // An entry is of the kind of its menu.
                const isInModern = place && "into" in place ? isMenuOfModern(draft, barWith(draft), place.into) : null;
                const wanted = { kind, location, prefix: solution?.prefix ?? "", label, isModern: isInModern ?? isModern };
                const { ribbon, button } = addButton(draft, own.value, wanted, surroundings);
                const placed = place ? moveButton(ribbon, barWith(ribbon), button, place, surroundings) : ribbon;
                // A button of the bar may stand anywhere there, but an entry must not end up outside of its menu.
                if (place && "into" in place && placed === ribbon) return null;
                edit(() => placed);
                givenNames.set(button.id, label);
                return button.id;
            },
            setAction: (button, place, action) => editCommand(button, (draft, _, surroundings) => setAction(draft, button, place, action, surroundings)),
            removeAction: (button, place) => editCommand(button, (draft, _, surroundings) => removeAction(draft, button, place, surroundings)),
            moveActionUp: (button, place) => editCommand(button, (draft, _, surroundings) => moveActionUp(draft, button, place, surroundings)),
            addCondition: (button, condition) =>
                editCommand(button, (draft, prefix, surroundings) => addCondition(draft, button, condition, prefix, surroundings)),
            setCondition(button, demand, change) {
                let name: ConditionName | null = null;
                editCommand(button, (draft, prefix, surroundings) => {
                    const result = change
                        ? changeCondition(draft, button, demand, change, prefix, surroundings)
                        : makeCondition(draft, button, demand, prefix, surroundings);
                    name = result?.name ?? null;
                    return result?.ribbon ?? draft;
                });
                return name;
            },
            removeCondition: (button, condition) => editCommand(button, (draft, _, surroundings) => removeCondition(draft, button, condition, surroundings)),
            loadScripts() {
                const { scripts } = get();
                // Somebody may have added one since the last look.
                set({ scripts: scripts.status === "ready" ? { ...scripts, outdated: true } : LOADING });
                return fill("scripts", () => loadScripts(client));
            },
            async loadColumns() {
                const { table } = get();
                if (!table || isWholeApp(table.name)) return;
                await Promise.all([fillOnce("columns", () => loadColumns(client, table.name)), fillOnce("screens", () => loadScreens(client, table.name))]);
            },
            async loadLanguages() {
                await fillOnce("languages", async () => {
                    const [installed, own] = await Promise.all([loadLanguages(client), loadUserLanguage(client)]);
                    return { installed, own };
                });
            },
            async loadApps() {
                const { table } = get();
                if (table) await fillOnce("apps", async () => (await loadApps(client, table)).apps);
            },
            loadIcons() {
                const { icons } = get();
                set({ icons: icons.status === "ready" ? { ...icons, outdated: true } : LOADING });
                return fill("icons", () => loadIconNames(client));
            },
            loadPictures: loadPicturesNamed,
            loadFunctions(script) {
                set({ functions: LOADING });
                return fill("functions", () => loadFunctions(client, script));
            },
            async openWithoutDraft() {
                const { table, location } = get();
                if (!table) return;
                drafts?.giveUp(table.name);
                await get().openTable(table, location);
            },
            undo() {
                const past = get().edits?.past ?? [];
                const draft = past.at(-1);
                if (draft) showDraft(past.length > 1 ? { draft, past: past.slice(0, -1) } : null);
            },
            loadPicturesOf: (ribbon) => showPictures(ribbon),
            replaceDraft(ribbon) {
                const { own, surroundings } = get();
                edit(() => (own.status === "ready" ? withPartsOfOthers(ribbon, own.value, surroundings) : ribbon));
            },
            settle: (table, published) => void takeStored(table, published, (kept) => rebased(kept, published)),
            takePlan({ published, ribbon: start }, draft) {
                const { table } = get();
                if (table?.name !== published.table || get().own.status !== "ready") return false;
                return takeStored(table, published, ({ own, edits }) => {
                    const now = carryOver(own, edits?.draft ?? own, published);
                    if (!now || changesBetween(now, start).length) return "stop";
                    const isSame = !changesBetween(own, published).length;
                    const past = isSame
                        ? [...(edits?.past ?? []), edits?.draft ?? own]
                        : [published, ...(changesBetween(published, start).length ? [start] : [])];
                    return { draft, past };
                });
            },
            startFrom: (table, { base, current }, changes) =>
                takeStored(table, current, ({ own, edits }) => {
                    if (changes === "drop") return null;
                    const draft = carryOver(base, edits?.draft ?? own, current);
                    if (!draft) return "stop";
                    return changesBetween(current, draft).length ? { draft, past: [current] } : null;
                }),
        };
    });
}
