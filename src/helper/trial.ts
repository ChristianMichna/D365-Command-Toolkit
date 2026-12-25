/** The trial run: the real app on the left, and beside it what the button does when the user clicks it there. */
import { newClick, resultOf, type Click } from "./click";
import { describe, watchFunctions, type Call, type Ended } from "./functions";
import { guard, restrict, type Realm, type Request } from "./guard";
import type { Kind, Texts } from "./texts";

export interface Trial {
    url: string;
    /** The id of the button in the ribbon. */
    button: string;
    label: string;
    /** The functions its conditions ask, and those its click runs. */
    rules: string[];
    actions: string[];
}

const SLOW_MS = 1000;
const GIVE_UP_MS = 90_000;
const SILENT_AFTER_MS = 3000;
/** The app shows its bar before the last conditions have answered. */
const MISSING_AFTER_MS = 3000;

type Child = Node | string | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Child[]): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.append(...children.filter((child) => child !== false));
    return element;
}

/** What the app itself was seen to write in a real environment: what the user has opened last, and how it is doing. */
const OF_APP = /\/(GetRecentItems|UpdateRecentItems|IsPdfEnabledForEntity|GetCopilotSettingsForEnvironment|msdyn_ReportToMonitoringHub|msdyn_d365autoinstall)$/;
/** Custom pages come from here. The app was seen to ask for it once or twice by itself, some seconds after it has started. */
const POWER_APPS = "https://apps.powerapps.com";
const pathOf = (url: string) => url.replace(/\?.*/s, "");

function kindOf({ method, url }: Request): Kind {
    if (/^https?:/.test(url) && !url.startsWith(location.origin)) return "foreign";
    const path = pathOf(url);
    if (path.endsWith("/$batch")) return "batch";
    if (!/\/api\/data\//.test(path) || path.endsWith("/$ref")) return "other";
    if (method === "PATCH") return "update";
    if (method === "DELETE") return "remove";
    if (method !== "POST") return "other";
    return /\/v[\d.]+\/[a-z\d_]+$/.test(path) ? "create" : "action";
}

/** The address without what is the same for all, and the content on one line. */
function textOf(write: Request): string {
    const where = write.url.replace(location.origin, "").replace(/^\/api\/data\/v[\d.]+\//, "");
    if (kindOf(write) === "batch") {
        const requests = [...write.body.matchAll(/^[ \t]*([a-z]+[ \t]+\S+)[ \t]+HTTP\/\d/gim)].map(([, request = ""]) => request);
        return requests.map((request) => request.replace(location.origin, "").replace(/\/api\/data\/v[\d.]+\//, "")).join(", ");
    }
    const method = kindOf(write) === "other" ? `${write.method} ` : "";
    return `${method}${where}${write.body ? `: ${write.body.replace(/\s+/g, " ").slice(0, 300)}` : ""}`;
}

export async function startTrial({ url, button, label, rules, actions }: Trial, texts: Texts): Promise<void> {
    const log = el("ol", "log");
    const state = el("p", "box", texts.starting);
    const badge = el("p", "hint", texts.noClick);
    const ruleRows = new Map(rules.map((name) => [name, el("li", "", el("strong", "", name), el("span", "hint", texts.notAsked))]));
    /** The last click on the button. */
    let click: Click | null = null;

    const again = el("button", "", texts.again);
    again.addEventListener("click", () => location.reload());
    const copy = el("button", "", texts.copy);
    copy.addEventListener("click", () => {
        void navigator.clipboard.writeText([label, ...(click?.lines ?? [])].join("\n")).then(() => (copy.textContent = texts.copied));
    });
    const checker = el("a", "", texts.checker);
    Object.assign(checker, { href: `${url}&ribbondebug=true`, target: "_blank", rel: "noopener" });

    // The frame takes this over from the page when it is made.
    restrict(document);
    const frame = el("iframe", "");
    frame.title = label;
    // No forms, no new tabs, and no way for the app to take over this page.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-modals");
    document.title = `${texts.title}: ${label}`;
    document.body.className = "trial";
    document.body.replaceChildren(
        frame,
        el(
            "aside",
            "",
            el("h1", "", `${texts.title}: ${label}`),
            el("p", "box good", el("strong", "", texts.safe), el("span", "hint", texts.safeHint)),
            state,
            rules.length > 0 && el("h2", "", texts.rules),
            rules.length > 0 && el("ol", "", ...ruleRows.values()),
            el("h2", "", texts.log),
            badge,
            log,
            el("div", "actions", again, copy, checker),
        ),
    );

    // Asking the frame for its window later would guard it, and before the app is in it that is too early.
    const app = frame.contentWindow as Realm;

    /** Other addresses to which the app has sent something before the first click. */
    const ofApp = new Set<string>();

    const show = (box: HTMLElement, look: string, title: string, hint = "") => {
        box.className = look;
        box.replaceChildren(el("strong", "", title), ...(hint ? [el("span", "hint", hint)] : []));
    };
    const settle = () => {
        if (!click) return;
        const result = resultOf(click, actions.length > 0);
        const look = { running: "box", failed: "box bad", silent: "box warn", clean: "box good" }[result];
        const hints = [result === "failed" && click.isDoubtful && texts.failedLater, click.held.size > 0 && texts.held([...click.held].join(", "))];
        show(badge, look, texts.results[result], hints.filter(Boolean).join(" "));
    };
    const row = (kind: Kind, text: string, tag = "") => {
        if (!click) return;
        const time = texts.seconds(performance.now() - click.startedAt);
        click.lines.push([time, texts.kinds[kind], text, tag].filter(Boolean).join("  "));
        log.append(
            el("li", "", el("time", "", time), el("strong", "", texts.kinds[kind]), el("span", "hint", text), tag !== "" && el("span", "tag warn", tag)),
        );
    };
    const hold = (kind: Kind, text: string) => {
        row(kind, text, texts.blockedTag);
        click?.held.add(texts.kinds[kind]);
        settle();
    };
    const fail = (kind: Kind, text: string) => {
        if (click && !click.hasFailed) Object.assign(click, { hasFailed: true, isDoubtful: click.hasMadeUp });
        row(kind, text);
        settle();
    };

    const ruleStarted =
        (call: Call): Ended =>
        (outcome, ms) => {
            const time = texts.seconds(ms);
            const isSilent = "value" in outcome && outcome.value === "undefined";
            const look = "error" in outcome ? "bad" : isSilent || ms >= SLOW_MS ? "warn" : outcome.value === "true" ? "good" : "";
            const text = "error" in outcome ? `${texts.kinds.threw}: ${outcome.error}` : `${outcome.value} · ${time}`;
            const hints = [isSilent && texts.noAnswer, ms >= SLOW_MS && texts.slow(time)].filter((hint) => hint !== false);
            ruleRows
                .get(call.name)
                ?.replaceChildren(el("strong", "", call.name), el("span", `tag ${look}`, text), ...hints.map((hint) => el("span", "hint", hint)));
        };
    const actionStarted = (call: Call): Ended => {
        const mine = click;
        if (!mine) return () => {};
        row("started", [call.name, call.args.length > 0 && texts.gets(call.args.join(", "))].filter(Boolean).join(", "));
        mine.running++;
        mine.hasSeenFunction = true;
        settle();
        return (outcome, ms) => {
            mine.running--;
            // The log shows a newer click by now.
            if (mine !== click) return;
            if ("error" in outcome) return fail("threw", `${call.name}: ${outcome.error}`);
            const time = texts.seconds(ms);
            row("ended", `${call.name}, ${outcome.value === "undefined" ? time : texts.returns(outcome.value, time)}`);
            settle();
        };
    };
    const started = (call: Call): Ended => {
        const ends = [rules.includes(call.name) && ruleStarted(call), actions.includes(call.name) && actionStarted(call)];
        return (outcome, ms) => ends.forEach((end) => end && end(outcome, ms));
    };

    const blocked = (write: Request, by: Realm) => {
        const path = pathOf(write.url);
        const isOfApp = by === app && kindOf(write) === "foreign";
        if (!click && isOfApp) ofApp.add(path);
        if (OF_APP.test(path) || (isOfApp && ofApp.has(path))) return;
        hold(kindOf(write), textOf(write));
        // A worker or a frame gets no answer at all. Their names are not in capitals.
        if (!click || click.hasMadeUp || !/^[A-Z]+$/.test(write.method)) return;
        click.hasMadeUp = true;
        row("madeUp", texts.madeUp);
    };
    const passed = (read: Request, by: Realm) => {
        if (by !== app && kindOf(read) === "foreign") row("foreignRead", textOf(read), texts.passedTag);
    };

    const isButton = (element: Element) => element.getAttribute("data-id")?.split("|").pop() === button;
    const findButton = () => [...(frame.contentDocument?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find(isButton);
    const clicked = ({ target }: Event) => {
        const path = (target as Element).closest("[data-id]");
        if (!path || !isButton(path)) return;
        const mine = (click = newClick());
        log.replaceChildren();
        row("click", label);
        settle();
        setTimeout(() => {
            if (mine !== click || mine.hasSeenFunction) return;
            mine.isOverdue = true;
            if (actions.length) row("silent", texts.silent);
            settle();
        }, SILENT_AFTER_MS);
    };

    const listening = new WeakSet();
    const entered = (realm: Realm) => {
        if (realm === window) return;
        if (realm === app) {
            realm.document.addEventListener("click", clicked, true);
            return;
        }
        // The scripts of the customer run in the inner frames of the app. The app itself logs a lot in its own window.
        if (listening.has(realm.console)) return;
        listening.add(realm.console);
        realm.addEventListener("error", ({ message }) => fail("error", message));
        realm.addEventListener("unhandledrejection", ({ reason }) => fail("error", describe(reason)));
        for (const level of ["log", "info", "warn", "error"] as const) {
            const native = realm.console[level].bind(realm.console);
            realm.console[level] = (...args: unknown[]) => {
                row("console", args.map((arg) => (typeof arg === "string" ? arg : describe(arg))).join(" "));
                native(...args);
            };
        }
    };
    const ran = (realm: Realm) => {
        watchFunctions(realm, [...rules, ...actions], started);
    };
    const opened = (page: string) => {
        if (page.startsWith(POWER_APPS)) row("powerApps", texts.powerApps, texts.blockedTag);
        else hold("opened", page);
    };
    const reports = { blocked, passed, opened, entered, ran };

    // Older scripts look for the app in the topmost window, which is this page here.
    Object.defineProperty(window, "Xrm", { get: () => (app as unknown as { Xrm: unknown }).Xrm });
    guard(window, reports);

    // Without this the app tries another server first, and loads itself anew when it cannot reach it.
    const appUrl = `${url}&useSecondaryCdnEndpoint=true`;
    const html = await fetch(appUrl).then(
        (answer) => (answer.ok ? answer.text() : ""),
        () => "",
    );
    // Opening the document takes away what listens to it, so the guard has to come after.
    app.document.open();
    // The app reads from its address what it shall show.
    app.history.replaceState(null, "", appUrl);
    guard(app, reports);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Nothing else runs the scripts of a page in a window that already has its guard.
    app.document.write(html);
    app.document.close();

    const startedAt = performance.now();
    let barSince = Infinity;
    setInterval(() => {
        const found = findButton();
        const now = performance.now();
        if (frame.contentDocument?.querySelector("[role=menubar] button")) barSince = Math.min(barSince, now);
        if (!frame.contentDocument) show(state, "box warn", texts.left, texts.leftHint);
        else if (found) {
            found.style.outline = "3px solid #6c5cff";
            show(state, "box good", texts.there, texts.thereHint(label));
        } else if (now - barSince >= MISSING_AFTER_MS) show(state, "box warn", texts.missing, texts.missingHint);
        else if (!html || (barSince === Infinity && now - startedAt > GIVE_UP_MS)) show(state, "box bad", texts.notStarted);
    }, 500);
}
