/** The trial run: the real app on the left, and beside it what the button does when the user clicks it there. */
import { describe, watchFunctions, type Call, type Outcome } from "./functions";
import { guard, type Realm, type Request } from "./guard";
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
    const lines: string[] = [];

    const again = el("button", "", texts.again);
    again.addEventListener("click", () => location.reload());
    const copy = el("button", "", texts.copy);
    copy.addEventListener("click", () => {
        void navigator.clipboard.writeText([label, ...lines].join("\n")).then(() => (copy.textContent = texts.copied));
    });
    const checker = el("a", "", texts.checker);
    Object.assign(checker, { href: `${url}&ribbondebug=true`, target: "_blank", rel: "noopener" });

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

    let clickedAt: number | null = null;
    let running = 0;
    let hasFailed = false;
    let hasMadeUp = false;
    /** No function has started since the click. */
    let isWaiting = false;
    /** What was blocked since the click. */
    const held = new Set<string>();
    /** Other addresses to which the app has sent something before the first click. */
    const beforeClick = new Set<string>();

    const show = (box: HTMLElement, look: string, title: string, hint = "") => {
        box.className = look;
        box.replaceChildren(el("strong", "", title), ...(hint ? [el("span", "hint", hint)] : []));
    };
    const row = (kind: Kind, text: string, tag?: { look: string; text: string }) => {
        if (clickedAt === null) return;
        const time = texts.seconds(performance.now() - clickedAt);
        lines.push([time, texts.kinds[kind], text, tag?.text].filter(Boolean).join("  "));
        const mark = tag !== undefined && el("span", `tag ${tag.look}`, tag.text);
        log.append(el("li", "", el("time", "", time), el("strong", "", texts.kinds[kind]), el("span", "hint", text), mark));
        if (!tag) return;
        held.add(texts.kinds[kind]);
        settle();
    };
    const settle = () => {
        const hint = held.size ? texts.held([...held].join(", ")) : "";
        if (running > 0 || isWaiting) show(badge, "box", texts.running, hint);
        else if (hasFailed) show(badge, "box bad", texts.failed, hint);
        else show(badge, "box good", texts.clean, hint);
    };
    const fail = (kind: Kind, text: string) => {
        if (clickedAt === null) return;
        hasFailed = true;
        row(kind, text);
        settle();
    };

    const ruleStarted = (call: Call) => {
        call.ended = (outcome, ms) => {
            const time = texts.seconds(ms);
            const isSilent = "value" in outcome && outcome.value === "undefined";
            const look = "error" in outcome ? "bad" : isSilent || ms >= SLOW_MS ? "warn" : outcome.value === "true" ? "good" : "";
            const text = "error" in outcome ? `${texts.kinds.threw}: ${outcome.error}` : `${outcome.value} · ${time}`;
            const hints = [isSilent && texts.noAnswer, ms >= SLOW_MS && texts.slow(time)].filter((hint) => hint !== false);
            ruleRows
                .get(call.name)
                ?.replaceChildren(el("strong", "", call.name), el("span", `tag ${look}`, text), ...hints.map((hint) => el("span", "hint", hint)));
        };
    };
    const actionStarted = (call: Call) => {
        row("started", [call.name, call.args.length > 0 && texts.gets(call.args.join(", "))].filter(Boolean).join(", "));
        running++;
        isWaiting = false;
        settle();
        call.ended = (outcome: Outcome, ms: number) => {
            running--;
            if ("error" in outcome) return fail("threw", `${call.name}: ${outcome.error}`);
            row(
                "ended",
                outcome.value === "undefined" ? `${call.name}, ${texts.seconds(ms)}` : `${call.name}, ${texts.returns(outcome.value, texts.seconds(ms))}`,
            );
            settle();
        };
    };

    const blocked = (write: Request) => {
        const path = pathOf(write.url);
        if (clickedAt === null && kindOf(write) === "foreign") beforeClick.add(path);
        if (OF_APP.test(path) || beforeClick.has(path)) return;
        row(kindOf(write), textOf(write), { look: "warn", text: texts.blockedTag });
        if (!hasMadeUp) row("madeUp", texts.madeUp);
        hasMadeUp ||= clickedAt !== null;
    };

    const isButton = (element: Element) => element.getAttribute("data-id")?.split("|").pop() === button;
    const findButton = () => [...(frame.contentDocument?.querySelectorAll<HTMLElement>("[data-id]") ?? [])].find(isButton);
    const clicked = ({ target }: Event) => {
        const path = (target as Element).closest("[data-id]");
        if (!path || !isButton(path)) return;
        clickedAt = performance.now();
        hasFailed = hasMadeUp = false;
        isWaiting = true;
        held.clear();
        running = 0;
        lines.length = 0;
        log.replaceChildren();
        row("click", label);
        show(badge, "box", texts.running);
        setTimeout(() => {
            if (!isWaiting) return;
            isWaiting = false;
            if (actions.length) fail("silent", texts.silent);
            else settle();
        }, SILENT_AFTER_MS);
    };

    const listening = new WeakSet();
    const entered = (realm: Realm) => {
        if (realm === window) return;
        if (realm === frame.contentWindow) {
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
        watchFunctions(realm, rules, ruleStarted);
        watchFunctions(realm, actions, actionStarted);
    };
    const reports = { blocked, opened: (page: string) => row("opened", page, { look: "warn", text: texts.blockedTag }), entered, ran };

    // Only the empty pages in which the app runs the customer's scripts may load. The app itself must not load anew: it would come without the guard.
    const policy = el("meta", "");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = `frame-src ${location.origin}/uclient/blank.htm; worker-src 'none'; form-action 'none'`;
    document.head.append(policy);
    const inner = frame.contentWindow as Realm;
    guard(window, reports);

    // Without this the app tries another server first, and loads itself anew when it cannot reach it.
    const appUrl = `${url}&useSecondaryCdnEndpoint=true`;
    const html = await fetch(appUrl).then(
        (answer) => (answer.ok ? answer.text() : ""),
        () => "",
    );
    // Opening the document takes away what listens to it, so the guard has to come after.
    inner.document.open();
    // The app reads from its address what it shall show.
    inner.history.replaceState(null, "", appUrl);
    guard(inner, reports);
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Nothing else runs the scripts of a page in a window that already has its guard.
    inner.document.write(html);
    inner.document.close();

    const startedAt = performance.now();
    let barSince = Infinity;
    setInterval(() => {
        const found = findButton();
        const now = performance.now();
        if (frame.contentDocument?.querySelector("[role=menubar] button")) barSince = Math.min(barSince, now);
        if (found) {
            found.style.outline = "3px solid #6c5cff";
            show(state, "box good", texts.there, texts.thereHint(label));
        } else if (now - barSince >= MISSING_AFTER_MS) show(state, "box warn", texts.missing, texts.missingHint);
        else if (!html || (barSince === Infinity && now - startedAt > GIVE_UP_MS)) show(state, "box bad", texts.notStarted);
    }, 500);
}
