/* eslint-disable @typescript-eslint/unbound-method -- Here the methods of the browser are taken and replaced on purpose. All are called with their `this`. */
/**
 * Lets the real app run without saving anything. Every window of the app gets this before its scripts run: requests that only read go through, all
 * others end here and get a made-up answer.
 * It covers the ways scripts usually write. It is no wall against somebody who wants to get past it.
 */
import { guardFrameCode, nativeOf } from "./frameCode";
import { createsRecord, pathOf } from "./requests";

export type Realm = Window & typeof globalThis;

/** Something a script has sent, or wanted to. */
export interface Sent {
    method: string;
    url: string;
    /** Empty when it cannot be read as text. */
    body: string;
    /** Whether the script wants the record back that it writes. */
    wantsRecord?: boolean;
    /** Whether the script waits for an answer. It gets a made-up one. */
    isAnswered?: boolean;
}

export interface Reports {
    blocked: (write: Sent, by: Realm) => void;
    /** A read has gone out to the server. */
    passed: (read: Sent, by: Realm) => void;
    /** A worker or an open connection, which the script did not get. */
    refused: (what: string) => void;
    /** A page was to open, in a new tab or inside the app, and did not. */
    opened: (url: string) => void;
    /** The user wanted to open a link in a new tab, and could not. */
    keptTab: (url: string) => void;
    /** A window has its guard now, and its own scripts have not run yet. */
    entered: (realm: Realm) => void;
    /** A script has just run in the window. */
    ran: (realm: Realm) => void;
}

/** The record that a blocked "create" claims to have made. */
const MADE_UP_ID = "00000000-0000-4000-8000-000000000001";
const guarded = new WeakSet();

/** Whether every request in a batch is a GET. What cannot be read for certain counts as writing. */
function onlyReads(batch: string): boolean {
    const parts = batch.match(/^content-type:\s*application\/http\b/gim) ?? [];
    const requests = [...batch.matchAll(/^[ \t]*([a-z]+)[ \t]+\S+[ \t]+HTTP\/\d/gim)];
    return requests.length > 0 && requests.length === parts.length && requests.every(([, method]) => method === "GET");
}

const isBatch = (url: string) => /\/\$batch(\?|$)/.test(url);
const isReading = ({ method, url, body }: Sent) => /^(GET|HEAD|OPTIONS)$/.test(method) || (isBatch(url) && onlyReads(body));

function readObject(json: string): object | null {
    try {
        return Object(JSON.parse(json)) as object;
    } catch {
        return null;
    }
}
const WANTS_RECORD = /\breturn=representation\b/;

/** What the script gets instead of the answer of the server. */
function answerTo(request: Sent): { status: number; text: string; headers: Record<string, string> } {
    const { method, url, body, wantsRecord } = request;
    const path = pathOf(url);
    const isNew = createsRecord(request);
    if (isNew || method === "PATCH") {
        // The app only takes a form for saved when it learns which record that was.
        const id = isNew ? `${path}(${MADE_UP_ID})` : path;
        if (!wantsRecord) return { status: 204, text: "", headers: { "OData-EntityId": id } };
        const text = JSON.stringify({ ...(readObject(body) ?? {}), "@odata.id": id });
        return { status: isNew ? 201 : 200, text, headers: { "Content-Type": "application/json", "OData-EntityId": id } };
    }
    if (method === "POST" && !isBatch(url)) return { status: 200, text: "{}", headers: { "Content-Type": "application/json" } };
    return { status: 204, text: "", headers: {} };
}

function guardFetch(realm: Realm, { blocked, passed }: Reports) {
    const { fetch, Request, Response } = realm;
    realm.fetch = async (input, init) => {
        const request = new Request(input, init);
        const { method, url } = request;
        const body = /^(GET|HEAD)$/.test(method) ? "" : await request.clone().text();
        const asked = { method, url, body, isAnswered: true, wantsRecord: WANTS_RECORD.test(request.headers.get("Prefer") ?? "") };
        if (isReading(asked)) {
            passed(asked, realm);
            return fetch.call(realm, request);
        }
        blocked(asked, realm);
        const { status, text, headers } = answerTo(asked);
        return new Response(text || null, { status, headers });
    };
}

/** What each request was opened for. A script may open one with the functions of another window. */
const asked = new WeakMap<XMLHttpRequest, Sent & { isAsync: boolean }>();

function guardXhr(realm: Realm, { blocked, passed }: Reports) {
    const xhr = realm.XMLHttpRequest.prototype;
    const { open, send, setRequestHeader } = xhr as unknown as Record<"open" | "send" | "setRequestHeader", (this: XMLHttpRequest, ...rest: unknown[]) => void>;
    /** What a made-up answer has put on a request. */
    const madeUp = new WeakMap<XMLHttpRequest, string[]>();
    const answer = (request: XMLHttpRequest, to: Sent) => {
        const { status, text, headers } = answerTo(to);
        const all = Object.entries(headers);
        const values = {
            readyState: 4,
            status,
            statusText: "",
            responseURL: to.url,
            responseText: text,
            response: request.responseType === "json" ? (JSON.parse(text || "null") as unknown) : text,
            getResponseHeader: (name: string) => all.find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? null,
            getAllResponseHeaders: () => all.map(([key, value]) => `${key.toLowerCase()}: ${value}\r\n`).join(""),
        };
        madeUp.set(request, Object.keys(values));
        for (const [name, value] of Object.entries(values)) Object.defineProperty(request, name, { value, configurable: true });
        for (const event of ["readystatechange", "load", "loadend"]) request.dispatchEvent(new realm.ProgressEvent(event));
    };
    xhr.open = function (method: string, url: string | URL, ...rest: unknown[]) {
        // A script may use the same one again, and the next answer may be real.
        for (const name of madeUp.get(this) ?? []) Reflect.deleteProperty(this, name);
        // Only a missing word means "do not wait". An undefined one means "wait".
        const isAsync = !rest.length || Boolean(rest[0]);
        asked.set(this, { method: method.toUpperCase(), url: new URL(url, realm.document.baseURI).href, body: "", isAnswered: true, isAsync });
        open.call(this, method, url, isAsync, ...rest.slice(1));
    };
    xhr.setRequestHeader = function (name: string, value: string) {
        const request = asked.get(this);
        if (request && /^prefer$/i.test(name)) request.wantsRecord = WANTS_RECORD.test(value);
        setRequestHeader.call(this, name, value);
    };
    xhr.send = function (body) {
        const request = asked.get(this);
        if (!request) return send.call(this, body);
        if (typeof body === "string") request.body = body;
        if (isReading(request)) {
            passed(request, realm);
            return send.call(this, body);
        }
        blocked(request, realm);
        if (request.isAsync) realm.setTimeout(() => answer(this, request));
        else answer(this, request);
    };
}

/** A field called "action" or "method" hides what the form says itself. Its attributes stay readable. The button that sends it may say otherwise. */
const saidBy = (form: HTMLFormElement, button: HTMLElement | null, name: "action" | "method") =>
    button?.getAttribute(`form${name}`) ?? form.getAttribute(name) ?? "";
const isDialog = (form: HTMLFormElement, button: HTMLElement | null) => /^dialog$/i.test(saidBy(form, button, "method"));
function refuseForm(form: HTMLFormElement, button: HTMLElement | null, realm: Realm, { blocked, opened }: Pick<Reports, "blocked" | "opened">) {
    const url = new URL(saidBy(form, button, "action"), realm.document.baseURI).href;
    if (/^post$/i.test(saidBy(form, button, "method"))) blocked({ method: "POST", url, body: "" }, realm);
    else opened(url);
}
type Link = HTMLAnchorElement | HTMLAreaElement;
const opensTab = ({ target, download }: Link) => target !== "" && target !== "_self" && !download;

/** What was told a moment ago. */
const told = new Set<string>();
/** The browser tells about a page once for each policy, and a page can have inherited one and have its own as well. */
function isNews(url: string): boolean {
    if (told.has(url)) return false;
    told.add(url);
    setTimeout(() => told.delete(url), 100);
    return true;
}

/** The ways out that nobody waits for an answer on, and those that would open a connection nobody can look into. */
function guardOtherWays(realm: Realm, { blocked, refused, opened }: Reports) {
    const urlOf = (url: string | URL) => new URL(url, realm.document.baseURI).href;
    realm.navigator.sendBeacon = (url, body) => {
        blocked({ method: "POST", url: urlOf(url), body: typeof body === "string" ? body : "" }, realm);
        return true;
    };
    realm.open = (url = "") => {
        // The app may answer a click of the user with this, when a new tab was wanted. The log has it then.
        if (!told.has(urlOf(url))) opened(urlOf(url));
        return null;
    };
    const forms = realm.HTMLFormElement.prototype;
    const { submit } = forms;
    forms.submit = function () {
        if (isDialog(this, null)) submit.call(this);
        else refuseForm(this, null, realm, { blocked, opened });
    };
    // The page never learns of a click on a link that is not part of it.
    const links = realm.HTMLAnchorElement.prototype;
    const { click, dispatchEvent } = links;
    const stopDetached = (link: HTMLAnchorElement) => {
        if (link.isConnected || !opensTab(link)) return false;
        opened(link.href);
        link.addEventListener("click", (event) => event.preventDefault(), { once: true });
        return true;
    };
    links.click = function () {
        stopDetached(this);
        click.call(this);
    };
    links.dispatchEvent = function (event) {
        // An event that nobody can cancel would open the tab, so it does not even start.
        if (event.type === "click" && stopDetached(this) && !event.cancelable) return true;
        return dispatchEvent.call(this, event);
    };
    // The app does without these where the browser has none.
    for (const name of ["SharedWorker", "fetchLater"]) Reflect.deleteProperty(realm, name);
    for (const name of ["Worker", "WebSocket", "WebTransport", "EventSource"]) {
        if (!(name in realm)) continue;
        const refuse = function (url: string | URL) {
            refused(`${name} ${urlOf(url)}`);
            throw new realm.DOMException("The trial run does not allow this.", "SecurityError");
        };
        Object.defineProperty(realm, name, { value: refuse, configurable: true, writable: true });
    }
}

/** Taken from the first window, before its own are replaced. They work for the frames of every window. */
let frameWindow: (() => Realm | null) | undefined;
let frameDocument: (() => Document | null) | undefined;

function guardFrame(frame: HTMLIFrameElement, reports: Reports) {
    const inner = frameWindow?.call(frame) ?? null;
    // The page of another address is out of reach. The page does not let one load in the first place.
    if (inner && frameDocument?.call(frame)) guard(inner, reports);
    return inner;
}

function guardFrameAccess({ HTMLIFrameElement }: Realm, reports: Reports) {
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
        configurable: true,
        enumerable: true,
        get(this: HTMLIFrameElement) {
            return guardFrame(this, reports);
        },
    });
    Object.defineProperty(HTMLIFrameElement.prototype, "contentDocument", {
        configurable: true,
        enumerable: true,
        get(this: HTMLIFrameElement) {
            guardFrame(this, reports);
            return frameDocument?.call(this) ?? null;
        },
    });
}

/** Opening a page anew takes away all that listens to it. */
function guardWriting(realm: Realm, reports: Reports, clean: (markup: unknown) => string) {
    const pages = realm.Document.prototype;
    const { open } = pages as { open: (this: Document, ...rest: string[]) => Document };
    const reopen = (document: Document) => {
        const opened = open.call(document);
        listen(document, realm, reports);
        return opened;
    };
    Object.assign(pages, {
        open(this: Document, ...rest: string[]) {
            // With three words it opens a new tab, as the window does.
            return rest.length > 2 ? realm.open(...rest) : reopen(this);
        },
    });
    for (const name of ["write", "writeln"] as const) {
        const native = pages[name];
        pages[name] = function (...markup: string[]) {
            // Writing into a page that has loaded opens it anew.
            if (this.readyState === "complete") reopen(this);
            native.call(this, clean(markup.join("")));
            listen(this, realm, reports);
        };
    }
}

type Listeners = { [Name in keyof DocumentEventMap]?: (event: DocumentEventMap[Name]) => void };
const listeners = new WeakMap<Document, { first: Listeners; last: Listeners }>();

/** The path also names what is inside of a component that keeps its parts to itself. */
const linkOf = (event: Event) => event.composedPath().find((each) => (each as Partial<Element>).matches?.("a[href], area[href]")) as Link | undefined;
/** In a drawing the address of a link is an object. */
const addressOf = (link: Link) => new URL(link.getAttribute("href") ?? "", link.baseURI).href;
/** With a key held down or the middle button, the browser opens a link in a new tab, whatever the sandbox says. There the app would run without the guard. */
function stopNewTab(event: MouseEvent, reports: Reports) {
    const link = linkOf(event);
    if (!link || !(event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1)) return;
    event.preventDefault();
    if (isNews(addressOf(link))) reports.keptTab(addressOf(link));
}

function stopForm(event: SubmitEvent, realm: Realm, reports: Reports) {
    const form = event.target as HTMLFormElement;
    if (event.defaultPrevented || isDialog(form, event.submitter)) return;
    event.preventDefault();
    refuseForm(form, event.submitter, realm, reports);
}

function stopLink(event: MouseEvent, realm: Realm, reports: Reports) {
    const link = linkOf(event);
    // It would tell another address about the click.
    link?.removeAttribute("ping");
    // Whoever handles the click itself says so while the event is on its way.
    if (!link || event.defaultPrevented || !opensTab(link)) return;
    // This page itself is in no sandbox that would stop the tab.
    if (realm === window) event.preventDefault();
    const isStopped = event.defaultPrevented;
    setTimeout(() => (event.defaultPrevented && !isStopped) || reports.opened(addressOf(link)));
}

/** Looks on what happens in a page. Doing it twice changes nothing. */
function listen(document: Document, realm: Realm, reports: Reports) {
    const own = listeners.get(document) ?? {
        first: {
            load: ({ target }) => {
                const { localName } = target as Element;
                if (localName === "script") reports.ran(realm);
                if (localName === "iframe") guardFrame(target as HTMLIFrameElement, reports);
            },
            securitypolicyviolation: ({ effectiveDirective, blockedURI }) => {
                if (/^(frame|object)-src$/.test(effectiveDirective) && isNews(blockedURI)) reports.opened(blockedURI);
            },
            auxclick: (event) => stopNewTab(event, reports),
            click: (event) => {
                stopNewTab(event, reports);
                stopLink(event, realm, reports);
            },
        },
        // The policy would stop a form too, but then the browser shows an empty page in place of the one with the form. So it stops here, once all
        // others had their chance to take care of it.
        last: { submit: (event) => stopForm(event, realm, reports) },
    };
    listeners.set(document, own);
    for (const [name, listener] of Object.entries(own.first)) document.addEventListener(name, listener as (event: Event) => void, true);
    for (const [name, listener] of Object.entries(own.last)) document.addEventListener(name, listener as (event: Event) => void);
}

const restricted = new WeakSet();
/**
 * Lets no page load inside this one but the empty ones in which the app runs the scripts of the customer. A page from the server would come without the
 * guard, and so would the app itself if it loaded anew. The pages a script makes inherit this. One that comes from the server needs its own.
 */
export function restrict(document: Document): void {
    // A page that has not loaded yet has none. The guard comes by again then.
    const head = document.head as HTMLHeadElement | null;
    if (!head || restricted.has(head)) return;
    restricted.add(head);
    const policy = document.createElement("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = `frame-src ${window.origin}/uclient/blank.htm; object-src 'none'; worker-src 'none'; form-action 'none'`;
    head.append(policy);
}

export function guard(realm: Realm, reports: Reports): void {
    const { document } = realm;
    restrict(document);
    frameWindow ??= nativeOf<Realm | null>(realm.HTMLIFrameElement.prototype, "contentWindow")?.get;
    frameDocument ??= nativeOf<Document | null>(realm.HTMLIFrameElement.prototype, "contentDocument")?.get;
    // A frame gets a new document when its page has loaded. Depending on the browser it keeps its window.
    if (!guarded.has(document)) {
        guarded.add(document);
        listen(document, realm, reports);
        reports.entered(realm);
    }
    if (guarded.has(realm.Object)) return;
    guarded.add(realm.Object);
    guardFetch(realm, reports);
    guardXhr(realm, reports);
    guardOtherWays(realm, reports);
    guardFrameAccess(realm, reports);
    guardWriting(realm, reports, guardFrameCode(realm, reports));
}
