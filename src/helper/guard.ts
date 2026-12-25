/* eslint-disable @typescript-eslint/unbound-method -- Here the methods of the browser are taken and replaced on purpose. All are called with their `this`. */
/**
 * Lets the real app run without saving anything. Every window of the app gets this before its scripts run: requests that only read go through, all
 * others end here and get a made-up answer.
 * It covers the ways scripts usually write. It is no wall against somebody who wants to get past it.
 */
export type Realm = Window & typeof globalThis;

export interface Request {
    method: string;
    url: string;
    /** Empty when it cannot be read as text. */
    body: string;
    /** Whether the script wants the record back that it writes. */
    wantsRecord?: boolean;
}

export interface Reports {
    blocked: (write: Request, by: Realm) => void;
    /** A read has gone out to the server. */
    passed: (read: Request, by: Realm) => void;
    /** A page was to open, in a new tab or inside the app, and did not. */
    opened: (url: string) => void;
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
const isReading = ({ method, url, body }: Request) => /^(GET|HEAD|OPTIONS)$/.test(method) || (isBatch(url) && onlyReads(body));

function readObject(json: string): object | null {
    try {
        return Object(JSON.parse(json)) as object;
    } catch {
        return null;
    }
}
const WANTS_RECORD = /\breturn=representation\b/;

/** What the script gets instead of the answer of the server. */
function answerTo({ method, url, body, wantsRecord }: Request): { status: number; text: string; headers: Record<string, string> } {
    const path = url.replace(/\?.*/s, "");
    // Dataverse writes the names of its tables in small letters. Whatever else is posted is an action, a batch or another server.
    const isNew = method === "POST" && /\/api\/data\/v[\d.]+\/[a-z\d_]+$/.test(path);
    const id = isNew ? `${path}(${MADE_UP_ID})` : path;
    if (wantsRecord && (isNew || method === "PATCH")) {
        const record = { ...(readObject(body) ?? {}), "@odata.id": id };
        return { status: isNew ? 201 : 200, text: JSON.stringify(record), headers: { "Content-Type": "application/json", "OData-EntityId": id } };
    }
    // The app only takes a form for saved when it learns which record that was.
    if (isNew || method === "PATCH") return { status: 204, text: "", headers: { "OData-EntityId": id } };
    if (method === "POST" && !isBatch(url)) return { status: 200, text: "{}", headers: { "Content-Type": "application/json" } };
    return { status: 204, text: "", headers: {} };
}

function guardFetch(realm: Realm, { blocked, passed }: Reports) {
    const { fetch, Request, Response } = realm;
    realm.fetch = async (input, init) => {
        const request = new Request(input, init);
        const { method, url } = request;
        const body = /^(GET|HEAD)$/.test(method) ? "" : await request.clone().text();
        const asked = { method, url, body, wantsRecord: WANTS_RECORD.test(request.headers.get("Prefer") ?? "") };
        if (isReading(asked)) {
            passed(asked, realm);
            return fetch.call(realm, request);
        }
        blocked(asked, realm);
        const { status, text, headers } = answerTo(asked);
        return new Response(text || null, { status, headers });
    };
}

function guardXhr(realm: Realm, { blocked, passed }: Reports) {
    const asked = new WeakMap<XMLHttpRequest, Request & { isAsync: boolean }>();
    const xhr = realm.XMLHttpRequest.prototype;
    const { open, send, setRequestHeader } = xhr as unknown as Record<"open" | "send" | "setRequestHeader", (this: XMLHttpRequest, ...rest: unknown[]) => void>;
    /** What a made-up answer has put on a request. */
    const madeUp = new WeakMap<XMLHttpRequest, string[]>();
    const answer = (request: XMLHttpRequest, to: Request) => {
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
    xhr.open = function (method: string, url: string | URL, isAsync?: boolean, ...rest: unknown[]) {
        // A script may use the same one again, and the next answer may be real.
        for (const name of madeUp.get(this) ?? []) Reflect.deleteProperty(this, name);
        asked.set(this, { method: method.toUpperCase(), url: new URL(url, realm.document.baseURI).href, body: "", isAsync: isAsync ?? true });
        open.call(this, method, url, isAsync ?? true, ...rest);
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

/** The ways out that nobody waits for an answer on, and those that would open a connection nobody can look into. */
function guardOtherWays(realm: Realm, { blocked, opened }: Reports) {
    const urlOf = (url: string | URL) => new URL(url, realm.document.baseURI).href;
    realm.navigator.sendBeacon = (url, body) => {
        blocked({ method: "POST", url: urlOf(url), body: typeof body === "string" ? body : "" }, realm);
        return true;
    };
    realm.open = (url = "") => {
        opened(urlOf(url));
        return null;
    };
    const forms = realm.HTMLFormElement.prototype;
    forms.submit = forms.requestSubmit = function () {
        blocked({ method: this.method.toUpperCase(), url: this.action, body: "" }, realm);
    };
    // The app does without these where the browser has none.
    for (const name of ["SharedWorker", "fetchLater"]) Reflect.deleteProperty(realm, name);
    for (const name of ["Worker", "WebSocket", "WebTransport", "EventSource"]) {
        if (!(name in realm)) continue;
        const refuse = function (url: string | URL) {
            blocked({ method: name, url: urlOf(url), body: "" }, realm);
            throw new realm.DOMException("The trial run does not allow this.", "SecurityError");
        };
        Object.defineProperty(realm, name, { value: refuse, configurable: true, writable: true });
    }
}

const nativeOf = <T>(prototype: object, name: string) => Object.getOwnPropertyDescriptor(prototype, name) as TypedPropertyDescriptor<T> | undefined;
/** Taken from the first window, before its own are replaced. They work for the frames of every window. */
let frameWindow: (() => Realm | null) | undefined;
let frameDocument: (() => Document | null) | undefined;

function guardFrame(frame: HTMLIFrameElement, reports: Reports) {
    const inner = frameWindow?.call(frame) ?? null;
    // The page of another address is out of reach. The page does not let one load in the first place.
    if (inner && frameDocument?.call(frame)) guard(inner, reports);
    return inner;
}

/** A frame whose page comes with it as text would run its scripts before anybody can look into it. It stays empty. */
function guardFrames(realm: Realm, reports: Reports) {
    const { HTMLIFrameElement, Element, Document, DOMParser, Range, ShadowRoot } = realm;
    const refuse = (body: string) => reports.blocked({ method: "iframe", url: "", body }, realm);
    const isCode = (name: string, value: string) => /^srcdoc$/i.test(name) || (/^src$/i.test(name) && /^\s*javascript:/i.test(value));
    const cleaned = (markup: unknown) =>
        String(markup).replace(/<iframe\b(?:"[^"]*"|'[^']*'|[^"'>])*>/gi, (tag) => {
            const harmless = tag.replace(/\s(srcdoc|src(?=\s*=\s*["']?\s*javascript:))/gi, " data-blocked-$1");
            if (harmless !== tag) refuse(tag);
            return harmless;
        });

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
    for (const name of ["src", "srcdoc"] as const) {
        const native = nativeOf<string>(HTMLIFrameElement.prototype, name);
        if (!native) continue;
        Object.defineProperty(HTMLIFrameElement.prototype, name, {
            ...native,
            set(this: HTMLIFrameElement, value: string) {
                if (isCode(name, value)) refuse(value);
                else native.set?.call(this, value);
            },
        });
    }
    const { setAttribute } = Element.prototype;
    Element.prototype.setAttribute = function (name, value) {
        if (this.localName === "iframe" && isCode(name, value)) refuse(value);
        else setAttribute.call(this, name, value);
    };
    for (const [prototype, name] of [
        [Element.prototype, "innerHTML"],
        [Element.prototype, "outerHTML"],
        [ShadowRoot.prototype, "innerHTML"],
    ] as const) {
        const native = nativeOf<string>(prototype, name);
        if (!native) continue;
        Object.defineProperty(prototype, name, {
            ...native,
            set(this: Element, value: string | null) {
                native.set?.call(this, value === null ? "" : cleaned(value));
            },
        });
    }
    const { insertAdjacentHTML } = Element.prototype;
    Element.prototype.insertAdjacentHTML = function (position, markup) {
        insertAdjacentHTML.call(this, position, cleaned(markup));
    };
    const { parseFromString } = DOMParser.prototype;
    DOMParser.prototype.parseFromString = function (markup, type) {
        return parseFromString.call(this, type === "text/html" ? cleaned(markup) : markup, type);
    };
    const { createContextualFragment } = Range.prototype;
    Range.prototype.createContextualFragment = function (markup) {
        return createContextualFragment.call(this, cleaned(markup));
    };
    for (const name of ["write", "writeln"] as const) {
        const native = Document.prototype[name];
        Document.prototype[name] = function (...markup: string[]) {
            native.call(this, cleaned(markup.join("")));
        };
    }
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
        const loaded = ({ target }: Event) => {
            const element = target as Element;
            if (element.localName === "script") reports.ran(realm);
            if (element.localName === "iframe") guardFrame(element as HTMLIFrameElement, reports);
        };
        document.addEventListener("load", loaded, true);
        // A page that has inherited the policy and has its own as well tells it twice.
        let last = "";
        document.addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI }) => {
            if (!/^(frame|object)-src$/.test(effectiveDirective) || blockedURI === last) return;
            last = blockedURI;
            setTimeout(() => (last = ""), 100);
            reports.opened(blockedURI);
        });
        reports.entered(realm);
    }
    if (guarded.has(realm.Object)) return;
    guarded.add(realm.Object);
    guardFetch(realm, reports);
    guardXhr(realm, reports);
    guardOtherWays(realm, reports);
    guardFrames(realm, reports);
}
