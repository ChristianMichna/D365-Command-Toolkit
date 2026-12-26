/**
 * The page the tool brings into a development environment. It belongs to the same address as the app, so it can do two things the tool cannot:
 * empty what the app has stored in this browser, and look on while the app runs.
 */
import { textsFor } from "./texts";
import { startTrial } from "./trial";

const texts = textsFor(navigator.language);
const message = document.getElementById("message");
const say = (text: string) => {
    if (message) message.textContent = text;
};

/**
 * A used browser keeps showing the old command bar of an app.
 * Measured on a real environment: it takes both, the service worker and the local storage. Emptying one of them, or the caches and the database of
 * the app, still shows the old bar.
 */
async function forgetApp() {
    const removeWorkers = async () => {
        const workers = await navigator.serviceWorker.getRegistrations();
        await Promise.all(workers.map((worker) => worker.unregister()));
    };
    // Some browsers have no service workers, and one that hangs must not keep the user here.
    await Promise.race([removeWorkers().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 5000))]);
    localStorage.clear();
}

/** Dataverse lets a page have no parameter but this one. */
const asked = new URLSearchParams(new URLSearchParams(location.search).get("data") ?? "");
const get = (name: string, shape: RegExp) => {
    const value = asked.get(name) ?? "";
    return shape.test(value) ? value : "";
};
const ID = /^[0-9a-f-]{36}$/i;
const PLACES = ["form", "view", "subgrid", "top"] as const;
const app = get("app", ID);
const table = get("table", /^\w+$/);
const record = get("record", ID);
const place = PLACES.find((each) => each === asked.get("place")) ?? "view";
const button = asked.get("button");

document.documentElement.lang = texts === textsFor("de") ? "de" : "en";
if (!app || (!table && asked.has("table"))) say(texts.about);
else {
    const page = record ? `entityrecord&etn=${table}&id=${record}` : `entitylist&etn=${table}`;
    // The bar at the very top belongs to no table.
    const url = `/main.aspx?appid=${app}${table && `&pagetype=${page}`}`;
    say(texts.opening);
    void forgetApp().then(() => {
        if (button === null) location.replace(url);
        else {
            // These are only looked up and shown. One with a mistake in it has to stay, so that the page can say that it never started.
            const list = (name: string) => (asked.get(name) ?? "").split(",").filter(Boolean);
            void startTrial({ url, button, label: asked.get("label") || button, place, rules: list("rules"), actions: list("actions") }, texts);
        }
    });
}
