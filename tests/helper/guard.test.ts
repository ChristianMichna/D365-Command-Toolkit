import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guard, type Realm, type Request as Write } from "../../src/helper/guard";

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
    const blocked: Write[] = [];
    const opened: string[] = [];
    guard(realm, {
        blocked: ({ method, url, body }) => blocked.push({ method, url, body }),
        passed: () => {},
        opened: (page) => opened.push(page),
        entered: () => {},
        ran: () => {},
    });
    const isUntouched = () => Object.values(network).every((way) => way.mock.calls.length === 0);
    return { realm, network, blocked, opened, isUntouched };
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
        ["a web socket", (w: Realm) => expect(() => new w.WebSocket("wss://contoso.example")).toThrow("does not allow")],
        ["a worker", (w: Realm) => expect(() => new w.Worker("https://contoso.example/worker.js")).toThrow("does not allow")],
    ])("blocks writing by %s, and tells about it", async (_, write) => {
        const { realm, isUntouched, blocked } = appWindow();
        await Promise.resolve(write(realm));
        expect(isUntouched()).toBe(true);
        expect(blocked).toHaveLength(1);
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
        ["markup", (w: Realm) => (w.document.body.innerHTML = `<iframe title="a>b" srcdoc="${CODE}"></iframe>`)],
        [
            "parsed markup",
            (w: Realm) => w.document.body.append(new w.DOMParser().parseFromString(`<iframe srcdoc="${CODE}"></iframe>`, "text/html").body.firstChild!),
        ],
        ["markup beside another", (w: Realm) => w.document.body.insertAdjacentHTML("beforeend", "<iframe src='javascript:fetch(1)'></iframe>")],
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- Scripts still use it.
        ["a written page", (w: Realm) => w.document.write(`<iframe`, ` srcdoc="${CODE}"></iframe>`)],
    ])("keeps a frame empty that brings its code along as %s", (_, fill) => {
        const { realm, blocked } = appWindow();
        const frame = realm.document.createElement("iframe");
        fill(realm, frame);
        realm.document.body.append(frame);
        for (const each of realm.document.querySelectorAll("iframe")) {
            expect(each.hasAttribute("srcdoc")).toBe(false);
            expect(each.getAttribute("src") ?? "").not.toContain("javascript:");
        }
        expect(blocked).toHaveLength(1);
    });
});
