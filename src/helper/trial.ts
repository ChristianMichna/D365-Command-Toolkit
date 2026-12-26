/** The trial run: the real app on the left, and beside it what the button does when the user clicks it there. */
import { clickLog, type ClickLog } from "./clickLog";
import { describe, watchFunctions, type Call, type Ended } from "./functions";
import { guard, restrict, type Realm, type Reports } from "./guard";
import { openPanel, type Panel } from "./panel";
import { kindOf, pathOf, textOf } from "./requests";
import type { Texts } from "./texts";

export interface Trial {
    url: string;
    /** What the app calls the button on the page. */
    button: string;
    label: string;
    /** The bar it sits in. */
    place: "form" | "view" | "subgrid" | "top";
    /** The functions its conditions ask, and those its click runs. */
    rules: string[];
    actions: string[];
}

const LOAD_MS = 30_000;
const GIVE_UP_MS = 90_000;
/** The app shows its bar before the last conditions have answered. */
const MISSING_AFTER_MS = 3000;
/** What the app itself was seen to write in a real environment: what the user has opened last, and how it is doing. */
const OF_APP = /\/(GetRecentItems|UpdateRecentItems|IsPdfEnabledForEntity|GetCopilotSettingsForEnvironment|msdyn_ReportToMonitoringHub|msdyn_d365autoinstall)$/;
/** Custom pages come from here. The app was seen to ask for it once or twice by itself, some seconds after it has started. */
const POWER_APPS = "https://apps.powerapps.com";

/** Commands of a table have a name of several parts on the page. Those at the very top have only their own id. Seen in a real environment. */
const AT_TOP = "[id*='crm_header_global'][data-id]";
const OF_TABLE = "[data-id*='|']";

const lastPart = (element: Element) => element.getAttribute("data-id")?.split("|").pop();

/** What the guard sees, as far as it is about the button. `app` is the window of the app itself, where no script of the customer runs. */
function reportsTo(log: ClickLog, app: Realm, { button, rules, actions }: Trial, { showRule }: Panel, texts: Texts): Reports {
    /** Other addresses to which the app has sent something before the first click. */
    const ofApp = new Set<string>();
    const listening = new WeakSet();

    const clicked = ({ target }: Event) => {
        // What does not fit into the bar is in a menu, which is no part of the bar.
        const command = (target as Partial<Element>).closest?.(`:is([role=menubar], [role=menu]) :is(${OF_TABLE}, ${AT_TOP})`);
        if (!command) return;
        if (lastPart(command) === button) log.clicked();
        else log.clickedOther(command.textContent.trim() || (command.getAttribute("aria-label") ?? "").replace(/\n.*/s, ""));
    };
    const used = (event: Event) => {
        if (/^(Alt|Control|Meta|Shift)$/.test((event as KeyboardEvent).key)) return;
        // The function may have asked the user something, and goes on with the answer. The app shows the lists of a dialog beside it.
        if (!app.document.querySelector("[role=dialog], [role=alertdialog]")) log.wentOn();
    };
    const started = (call: Call): Ended => {
        const ended = actions.includes(call.name) && log.started(call);
        return (outcome, ms) => {
            if (rules.includes(call.name)) showRule(call.name, outcome, ms);
            if (ended) ended(outcome, ms);
        };
    };

    return {
        blocked: (write, by) => {
            const path = pathOf(write.url);
            const isOfApp = by === app && kindOf(write) === "foreign";
            if (!log.isOpen() && isOfApp) ofApp.add(path);
            if (OF_APP.test(path) || (isOfApp && ofApp.has(path))) return;
            log.hold(kindOf(write), textOf(write), { isAnswered: write.isAnswered });
        },
        passed: (read, by) => {
            if (by !== app && kindOf(read) === "foreign") log.row("foreignRead", textOf(read), texts.passedTag);
        },
        refused: (what) => log.hold("background", what),
        opened: (page) => {
            if (page.startsWith(POWER_APPS)) log.row("powerApps", texts.powerApps, texts.blockedTag);
            else log.hold("opened", page);
        },
        keptTab: (page) => log.row("newTab", page, texts.blockedTag),
        entered: (realm) => {
            if (realm === window) return;
            if (realm === app) {
                realm.document.addEventListener("click", clicked, true);
                for (const input of ["pointerdown", "keydown"]) realm.document.addEventListener(input, used, true);
                return;
            }
            // The scripts of the customer run in the inner frames of the app. The app itself logs a lot in its own window.
            if (listening.has(realm.console)) return;
            listening.add(realm.console);
            realm.addEventListener("error", ({ error, message }) => log.failed(error ?? message));
            realm.addEventListener("unhandledrejection", ({ reason }) => log.failed(reason));
            for (const level of ["log", "info", "warn", "error"] as const) {
                const native = realm.console[level].bind(realm.console);
                realm.console[level] = (...args: unknown[]) => {
                    log.row("console", args.map((arg) => (typeof arg === "string" ? arg : describe(arg))).join(" "));
                    native(...args);
                };
            }
        },
        ran: (realm) => watchFunctions(realm, [...rules, ...actions], started),
    };
}

/** Loads the app into its frame, with the guard in place before the first script runs. False when its page is out of reach. */
async function startApp(app: Realm, url: string, reports: Reports): Promise<boolean> {
    // Without this the app tries another server first, and loads itself anew when it cannot reach it.
    const appUrl = `${url}&useSecondaryCdnEndpoint=true`;
    const loaded = fetch(appUrl).then(
        (answer) => (answer.ok ? answer.text() : ""),
        () => "",
    );
    const html = await Promise.race([loaded, new Promise<string>((resolve) => setTimeout(resolve, LOAD_MS, ""))]);
    restrict(app.document);
    // Opening the document takes away what listens to it, so the guard has to come after.
    app.document.open();
    // The app reads from its address what it shall show.
    app.history.replaceState(null, "", appUrl);
    guard(app, reports);
    // Not earlier: it guards the frame too as soon as anything asks for its window, and what listens to it would be gone with the opening.
    guard(window, reports);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Nothing else runs the scripts of a page in a window that already has its guard.
    app.document.write(html);
    app.document.close();
    return html !== "";
}

/** Keeps telling whether the button is in the bar, and marks it there. */
function watchBar({ button, label, place }: Trial, { frame, showState }: Panel, hasPage: boolean, texts: Texts): void {
    const startedAt = performance.now();
    let barSince = Infinity;
    let shownPage = "";
    const isInForm = place === "form" || place === "subgrid";
    setInterval(() => {
        const page = frame.contentDocument;
        if (!page) return showState("warn", texts.left, texts.leftHint);
        const now = performance.now();
        const { search } = new URL(page.URL);
        // Another page of the app starts with the bar of the last one.
        if (search !== shownPage) {
            barSince = Infinity;
            if (shownPage) showState("", texts.looking);
        }
        shownPage = search;
        // The one at the top is there first. Neither needs to hold a command, as one without room for any has only the button for the others.
        const isBar = (bar: Element) => bar.querySelector("button") !== null && (bar.closest("#topBar") !== null) === (place === "top");
        if ([...page.querySelectorAll("[role=menubar]")].some(isBar)) barSince = Math.min(barSince, now);
        const found = [...page.querySelectorAll<HTMLElement>("[data-id]")].find((each) => lastPart(each) === button);
        if (found) {
            // Inside of the button, because the bar at the very top cuts off the rest. The white is for its dark ground.
            Object.assign(found.style, { outline: "3px solid #6c5cff", outlineOffset: "-3px", boxShadow: "inset 0 0 0 5px #fff" });
            showState("good", texts.there, texts.thereHint(label));
        } else if (barSince < Infinity && isInForm && !/[?&]pagetype=entityrecord\b/.test(search)) showState("warn", texts.openRecord, texts.where[place]);
        else if (now - barSince >= MISSING_AFTER_MS)
            showState("warn", texts.missing, place === "subgrid" ? texts.where.subgrid : place === "top" ? texts.missingAtTop : texts.missingHint);
        else if (!hasPage || (barSince === Infinity && now - startedAt > GIVE_UP_MS)) showState("bad", texts.notStarted);
    }, 500);
}

export async function startTrial(trial: Trial, texts: Texts): Promise<void> {
    const { url, label, rules, actions } = trial;
    const panel = openPanel({ label, url, rules, getLog: () => log.text() }, texts);
    const log = clickLog(label, actions, panel, texts);
    await new Promise((resolve) => panel.frame.addEventListener("load", resolve, { once: true }));
    // Not before, as the policy would stop the empty page too. From here on it keeps every other one out.
    restrict(document);
    const app = panel.frame.contentWindow as Realm;
    const reports = reportsTo(log, app, trial, panel, texts);
    // Older scripts look for the app in the topmost window, which is this page here.
    Object.defineProperty(window, "Xrm", { get: () => (app as unknown as { Xrm: unknown }).Xrm });
    watchBar(trial, panel, await startApp(app, url, reports), texts);
}
