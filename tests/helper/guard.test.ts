import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guard, type Realm, type Sent } from "../../src/helper/guard";

const API = "https://contoso.example/api/data/v9.2";

/** A window of the app, with the ways out as spies. jsdom has no `fetch` of its own. */
function appWindow(url = "about:blank") {
    const frame = document.createElement("iframe");
    frame.src = url;
    document.body.append(frame);
    const realm = frame.contentWindow as Realm;
    const network = {
        fetch: vi.fn(() => Promise.resolve(new Response("real"))),
        send: vi.fn(),
        sendBeacon: vi.fn(),
        submit: vi.fn(),
        open: vi.fn(),
        WebSocket: vi.fn(),
    };
    Object.assign(realm, { fetch: network.fetch, Request, Response, WebSocket: network.WebSocket, Worker: network.WebSocket, open: network.open });
    Object.assign(realm.navigator, { sendBeacon: network.sendBeacon });
    Object.assign(realm.XMLHttpRequest.prototype, { send: network.send });
    Object.assign(realm.HTMLFormElement.prototype, { submit: network.submit });
    const blocked: Sent[] = [];
    const opened: string[] = [];
    const refused: string[] = [];
    const kept: string[] = [];
    guard(realm, {
        blocked: ({ method, url, body }) => blocked.push({ method, url, body }),
        passed: () => {},
        refused: (what) => refused.push(what),
        keptTab: (page) => kept.push(page),
        opened: (page) => opened.push(page),
        entered: () => {},
        ran: () => {},
    });
    const isUntouched = () => Object.values(network).every((way) => way.mock.calls.length === 0);
    return { realm, network, blocked, opened, refused, kept, isUntouched };
}
afterEach(() => document.body.replaceChildren());

const batch = (methods: string[]) =>
    methods.map((method) => `--b\r\nContent-Type: application/http\r\n\r\n${method} ${API}/accounts HTTP/1.1\r\nAccept: application/json\r\n\r\n`).join("") +
    "--b--";

/** A request by XMLHttpRequest, as far as a script sees it. */
function xhr(realm: Realm, method: string, url: string, body: string | null, isAsync = true) {
    const request = new realm.XMLHttpRequest();
    request.open(method, url, isAsync);
    const loaded = new Promise<void>((resolve) => request.addEventListener("load", () => resolve()));
    request.send(body);
    return { request, loaded };
}

/** Sends a form the way a user does. */
function sendForm({ document }: Realm, method: string, action: string) {
    const form = Object.assign(document.createElement("form"), { method, action });
    form.append(document.createElement("button"));
    document.body.append(form);
    form.querySelector("button")!.click();
}

/** What a click on a link does, which jsdom cannot follow. */
function link({ document }: Realm, attributes: Partial<HTMLAnchorElement>) {
    return Object.assign(document.createElement("a"), attributes);
}

describe("the guard of the trial run", () => {
    it("lets every request through that only reads", async () => {
        const { realm, network, blocked } = appWindow();
        const answer = await realm.fetch(`${API}/accounts?$select=name`);
        expect(await answer.text()).toBe("real");
        await realm.fetch(`${API}/$batch`, { method: "POST", body: batch(["GET", "GET"]) });
        xhr(realm, "get", `${API}/accounts`, null);
        expect(network.fetch).toHaveBeenCalledTimes(2);
        expect(network.send).toHaveBeenCalledTimes(1);
        expect(blocked).toEqual([]);
    });

    it("lets a batch through only when every request in it is a GET", async () => {
        const method = fc.constantFrom("GET", "GET", "GET", "POST", "PATCH", "DELETE", "post", "get");
        await fc.assert(
            fc.asyncProperty(fc.array(method, { maxLength: 5 }), async (methods) => {
                const { realm, network } = appWindow();
                await realm.fetch(`${API}/$batch`, { method: "POST", body: batch(methods) });
                expect(network.fetch).toHaveBeenCalledTimes(methods.length > 0 && methods.every((each) => each === "GET") ? 1 : 0);
            }),
        );
    });

    it("blocks a batch whose requests it cannot tell for certain", async () => {
        const { realm, isUntouched, blocked } = appWindow();
        const oneUnclear = batch(["GET", "GET"]).replace("GET", "POST accounts\r\nGET-");
        for (const body of [oneUnclear, "GET /accounts", ""]) await realm.fetch(`${API}/$batch`, { method: "POST", body });
        xhr(realm, "POST", `${API}/$batch`, null);
        expect(isUntouched()).toBe(true);
        expect(blocked).toHaveLength(4);
    });

    it.each([
        ["fetch", (w: Realm) => w.fetch(`${API}/accounts`, { method: "POST", body: "{}" })],
        ["fetch with a request", (w: Realm) => w.fetch(new Request(`${API}/accounts(1)`, { method: "DELETE" }))],
        ["fetch to another address", (w: Realm) => w.fetch("https://flow.example/run", { method: "PUT", body: "{}" })],
        ["XMLHttpRequest", (w: Realm) => xhr(w, "patch", `${API}/accounts(1)`, "{}").loaded],
        ["XMLHttpRequest that waits", (w: Realm) => xhr(w, "POST", `${API}/accounts`, "{}", false)],
        ["a beacon", (w: Realm) => w.navigator.sendBeacon(`${API}/accounts`, "{}")],
        ["a form", (w: Realm) => Object.assign(w.document.createElement("form"), { method: "post", action: `${API}/accounts` }).submit()],
        ["the button of a form", (w: Realm) => sendForm(w, "post", `${API}/accounts`)],
    ])("blocks writing by %s, and tells about it", async (_, write) => {
        const { realm, isUntouched, blocked } = appWindow();
        await Promise.resolve(write(realm));
        await vi.waitFor(() => expect(blocked).toHaveLength(1));
        expect(isUntouched()).toBe(true);
    });

    it("gives a script no worker and no open connection", () => {
        const { realm, refused, isUntouched } = appWindow();
        expect(() => new realm.WebSocket("wss://contoso.example")).toThrow("does not allow");
        expect(() => new realm.Worker("https://contoso.example/worker.js")).toThrow("does not allow");
        expect(refused).toEqual(["Worker https://contoso.example/worker.js", "WebSocket wss://contoso.example/"].reverse());
        expect(isUntouched()).toBe(true);
    });

    it("answers an action with something to read, also when its name could be that of a table", async () => {
        const { realm } = appWindow();
        const answers = ["contoso_approveorder", "contoso_Approve"].map(async (name) => (await realm.fetch(`${API}/${name}`, { method: "POST" })).text());
        expect(await Promise.all(answers)).toEqual(["{}", "{}"]);
    });

    it("answers as if it had worked, so that the script goes on", async () => {
        const { realm, blocked } = appWindow();
        const created = await realm.fetch(`${API}/accounts?$select=name`, { method: "POST", body: '{"name":"A"}' });
        expect([created.status, created.headers.get("OData-EntityId")]).toEqual([204, expect.stringMatching(/\/accounts\([\d-]{36}\)$/)]);
        expect(blocked[0]).toEqual({ method: "POST", url: `${API}/accounts?$select=name`, body: '{"name":"A"}' });
        expect(await (await realm.fetch(`${API}/contoso_Approve`, { method: "POST" })).json()).toEqual({});

        expect((await realm.fetch(`${API}/accounts(1)`, { method: "PATCH", body: "{}" })).headers.get("OData-EntityId")).toBe(`${API}/accounts(1)`);

        const { request, loaded } = xhr(realm, "POST", `${API}/accounts`, "{}");
        await loaded;
        expect([request.readyState, request.status, request.getResponseHeader("odata-entityid")]).toEqual([4, 204, expect.stringContaining("/accounts(")]);
        expect(xhr(realm, "DELETE", `${API}/accounts(1)`, null, false).request.status).toBe(204);
    });

    it("gives the record back to a script that asks for it", async () => {
        const { realm } = appWindow();
        const headers = { Prefer: 'odata.include-annotations="*",return=representation' };
        const created = await realm.fetch(`${API}/accounts`, { method: "POST", body: '{"name":"A"}', headers });
        const record = { name: "A", "@odata.id": expect.stringMatching(/\/accounts\([\d-]{36}\)$/) as string };
        expect([created.status, await created.json()]).toEqual([201, record]);

        const request = new realm.XMLHttpRequest();
        request.open("POST", `${API}/accounts`, false);
        request.setRequestHeader("prefer", "return=representation");
        request.send('{"name":"A"}');
        expect([request.status, JSON.parse(request.responseText)]).toEqual([201, record]);
    });

    it("leaves nothing of a made-up answer on a request that is used again", () => {
        const { realm } = appWindow();
        const { request } = xhr(realm, "DELETE", `${API}/accounts(1)`, null, false);
        expect(request.status).toBe(204);
        request.open("GET", `${API}/accounts`);
        expect([request.readyState, request.status, request.getResponseHeader("odata-entityid")]).toEqual([1, 0, null]);
    });

    it("lets no page load inside the app but the empty ones of the app, in none of its windows", () => {
        const { realm, opened } = appWindow();
        const holder = realm.document.createElement("iframe");
        realm.document.body.append(holder);
        for (const { document } of [realm, holder.contentWindow as Realm]) {
            const policies = [...document.querySelectorAll("meta[http-equiv=Content-Security-Policy]")].map((meta) => meta.getAttribute("content"));
            expect(policies).toEqual([`frame-src ${origin}/uclient/blank.htm; object-src 'none'; worker-src 'none'; form-action 'none'`]);
        }
        const violation = { effectiveDirective: "frame-src", blockedURI: "https://contoso.example/WebResources/dialog.html" };
        const tell = () => realm.document.dispatchEvent(Object.assign(new realm.Event("securitypolicyviolation"), violation));
        // The browser tells it once for each policy.
        tell();
        tell();
        expect(opened).toEqual([violation.blockedURI]);
    });

    it("opens no other page", () => {
        const { realm, opened, isUntouched } = appWindow();
        expect(realm.open("https://contoso.example/order")).toBeNull();
        expect(opened).toEqual(["https://contoso.example/order"]);
        expect(isUntouched()).toBe(true);
    });

    it("tells about links and forms that would lead to another page, but not about those the script handles itself", async () => {
        const { realm, opened } = appWindow();
        const page = (name: string) => `https://contoso.example/${name}`;
        link(realm, { href: page("detached"), target: "_blank" }).click();
        // Nobody can cancel this event, so it must not even arrive.
        const arrived = vi.fn();
        link(realm, { href: page("dispatched"), target: "_blank", onclick: arrived }).dispatchEvent(new realm.MouseEvent("click"));
        expect(arrived).not.toHaveBeenCalled();
        const attached = link(realm, { href: page("attached"), target: "_blank" });
        const handled = link(realm, { href: page("handled"), target: "_blank", onclick: () => false });
        const file = link(realm, { href: page("file"), target: "_blank", download: "orders.csv" });
        realm.document.body.append(attached, handled, file);
        for (const each of [attached, handled, file]) each.click();
        sendForm(realm, "get", page("search"));
        await vi.waitFor(() => expect(opened).toEqual([page("detached"), page("dispatched"), page("search"), page("attached")]));
    });

    it.each([
        ["Ctrl", "click", { ctrlKey: true }],
        ["Cmd", "click", { metaKey: true }],
        ["Shift", "click", { shiftKey: true }],
        ["the middle button", "auxclick", { button: 1 }],
    ])("keeps the user from opening the unguarded app in a new tab with %s", (key, type, how) => {
        const { realm, opened, kept } = appWindow();
        const component = (inside: string) => {
            const element = realm.document.createElement("div");
            element.attachShadow({ mode: "open" }).innerHTML = inside;
            return element;
        };
        const page = (name: string) => `https://contoso.example/${encodeURIComponent(key)}/${name}`;
        const linkTo = (name: string, inside: string) => `<a href="${page(name)}">${inside}</a>`;
        realm.document.body.innerHTML = `${linkTo("plain", "<span></span>")}<svg><a href="${page("drawing")}"><g></g></a></svg><map><area href="${page("area")}"></map>`;
        const inside = component(linkTo("inside", "<span></span>"));
        const around = component(linkTo("around", "<slot></slot>"));
        around.append(realm.document.createElement("span"));
        realm.document.body.append(inside, around);
        const parts = [...realm.document.querySelectorAll("a > span, g, area, div > span"), inside.shadowRoot!.querySelector("span")!];
        for (const part of parts) {
            const event = new realm.MouseEvent(type, { bubbles: true, cancelable: true, composed: true, ...how });
            part.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(true);
        }
        expect(kept).toEqual(["plain", "drawing", "area", "around", "inside"].map(page));
        // Some apps open the tab themselves then.
        realm.open(page("inside"));
        // The user did that, no script.
        expect(opened).toEqual([]);
    });

    it("knows a request that was opened with the functions of another window", () => {
        const { realm, network, blocked } = appWindow();
        const holder = realm.document.createElement("iframe");
        realm.document.body.append(holder);
        const request = new realm.XMLHttpRequest();
        (holder.contentWindow as Realm).XMLHttpRequest.prototype.open.call(request, "DELETE", `${API}/accounts(1)`, true);
        request.send();
        expect(network.send).not.toHaveBeenCalled();
        expect(blocked).toHaveLength(1);
    });

    it("reads where a form leads although its fields have the same names", () => {
        const { realm, opened, blocked } = appWindow();
        const fields = '<input name="action"><input name="method"><button></button>';
        realm.document.body.innerHTML = `<form action="${API}/accounts" method="post">${fields}</form><form action="https://contoso.example/a">${fields}</form>`;
        const [first, second] = realm.document.querySelectorAll("button");
        first!.click();
        second!.click();
        expect(opened).toEqual(["https://contoso.example/a"]);
        // A button may send the form elsewhere.
        second!.setAttribute("formmethod", "post");
        second!.setAttribute("formaction", `${API}/contacts`);
        second!.click();
        expect(blocked.map(({ url }) => url)).toEqual([`${API}/accounts`, `${API}/contacts`]);
    });

    it("waits for the answer when a script passes on that it has not decided", () => {
        const { realm } = appWindow();
        const request = new realm.XMLHttpRequest();
        request.open("POST", `${API}/accounts`, undefined as unknown as boolean);
        request.send("{}");
        expect(request.status).toBe(204);
    });

    it("keeps looking on in a page that a script opens anew", () => {
        const { realm, opened } = appWindow();
        const violate = (blockedURI: string) => {
            const event = new realm.Event("securitypolicyviolation");
            realm.document.dispatchEvent(Object.assign(event, { effectiveDirective: "frame-src", blockedURI }));
        };
        realm.document.open();
        violate("https://contoso.example/a");
        realm.document.close();
        realm.document.write("<p>A</p>"); // eslint-disable-line @typescript-eslint/no-deprecated -- Scripts still use it.
        violate("https://contoso.example/b");
        expect(opened).toEqual(["https://contoso.example/a", "https://contoso.example/b"]);
    });

    it("guards the frames a script makes itself, before the script gets to them", () => {
        const { realm, blocked } = appWindow();
        const holder = realm.document.createElement("div");
        realm.document.body.append(holder);
        holder.innerHTML = "<p>A</p><iframe></iframe>";
        const frame = holder.querySelector("iframe")!;
        for (const inner of [frame.contentDocument?.defaultView, frame.contentWindow]) inner?.navigator.sendBeacon(`${API}/accounts`, "{}");
        expect(blocked).toEqual(Array(2).fill({ method: "POST", url: `${API}/accounts`, body: "{}" }));
    });

    const CODE = "<script>fetch('/api')</script>";
    it.each([
        ["a property", (_: Realm, frame: HTMLIFrameElement) => (frame.srcdoc = CODE)],
        ["an attribute", (_: Realm, frame: HTMLIFrameElement) => frame.setAttribute("srcDoc", CODE)],
        ["an address", (_: Realm, frame: HTMLIFrameElement) => (frame.src = " javascript:fetch('/api')")],
        ["an attribute with a namespace", (_: Realm, frame: HTMLIFrameElement) => frame.setAttributeNS(null, "srcdoc", CODE)],
        ["an address in disguise", (_: Realm, frame: HTMLIFrameElement) => (frame.src = "java\nscript:fetch('/api')")],
        ["markup without spaces", (w: Realm) => (w.document.body.innerHTML = `<iframe title="A"srcdoc="${CODE}"></iframe>`)],
        ["markup in disguise", (w: Realm) => (w.document.body.innerHTML = `<iframe/src="&#106;avascript:fetch(1)"></iframe>`)],
        ["markup", (w: Realm) => (w.document.body.innerHTML = `<iframe title="a>b" srcdoc="${CODE}"></iframe>`)],
        [
            "parsed markup",
            (w: Realm) => w.document.body.append(new w.DOMParser().parseFromString(`<iframe srcdoc="${CODE}"></iframe>`, "text/html").body.firstChild!),
        ],
        ["markup beside another", (w: Realm) => w.document.body.insertAdjacentHTML("beforeend", "<iframe src='javascript:fetch(1)'></iframe>")],
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Scripts still use it.
        ["a written page", (w: Realm) => w.document.write(`<iframe`, ` srcdoc="${CODE}"></iframe>`)],
    ])("keeps a frame empty that brings its code along as %s", (_, fill) => {
        const { realm, opened } = appWindow();
        const frame = realm.document.createElement("iframe");
        fill(realm, frame);
        realm.document.body.append(frame);
        for (const each of realm.document.querySelectorAll("iframe")) {
            expect(each.hasAttribute("srcdoc")).toBe(false);
            expect(each.getAttribute("src") ?? "").toBe("");
        }
        expect(opened).toHaveLength(1);
    });

    it("takes an address that only says empty for what it is", () => {
        const { realm, opened } = appWindow();
        realm.document.body.innerHTML = '<iframe src="javascript:false"></iframe><iframe src="javascript:void(0);"></iframe>';
        expect(opened).toEqual([]);
    });
});
