/** What the user sees beside the app. */
import { describe, type Outcome } from "./functions";
import type { Kind, Texts } from "./texts";

const SLOW_MS = 1000;

type Child = Node | string | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Child[]): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.append(...children.filter((child) => child !== false));
    return element;
}

type Look = "" | "good" | "warn" | "bad";

/** A box that says how things are. Screen readers read it out when it changes. */
function box(text: string) {
    const element = el("p", "hint", text);
    element.role = "status";
    let shown = "";
    const show = (look: Look, title: string, hint = "") => {
        const next = [look, title, hint].join("\n");
        if (next === shown) return;
        shown = next;
        element.className = `box ${look}`;
        element.replaceChildren(el("strong", "", title), ...(hint ? [el("span", "hint", hint)] : []));
    };
    return { element, show };
}

interface Shown {
    label: string;
    url: string;
    rules: readonly string[];
    /** The log as text. */
    getLog: () => string;
}

/** Fills the page: the frame for the app on the left, the panel on the right. */
export function openPanel({ label, url, rules, getLog }: Shown, texts: Texts) {
    const state = box(texts.starting);
    const result = box(texts.noClick);
    const log = el("ol", "log");
    const ruleRows = new Map(rules.map((name) => [name, el("li", "", el("strong", "", name), el("span", "hint", texts.notAsked))]));

    const again = el("button", "", texts.again);
    again.addEventListener("click", () => location.reload());
    const copy = el("button", "", texts.copy);
    copy.addEventListener("click", () => {
        const say = (text: string) => () => (copy.textContent = text);
        void navigator.clipboard.writeText(getLog()).then(say(texts.copied), say(texts.notCopied));
    });
    // Taken before the guard replaces it. This tab shall open.
    const openTab = window.open.bind(window);
    const checker = el("button", "", texts.checker);
    checker.addEventListener("click", () => openTab(`${url}&ribbondebug=true`, "_blank", "noopener"));

    const frame = el("iframe", "");
    frame.title = label;
    // Without a page of its own the browser would load the app anew, and lose it, when the user goes back.
    frame.src = URL.createObjectURL(new Blob(["<!doctype html>"], { type: "text/html" }));
    // No new tabs from a script, and no way for the app to take over this page. Downloads and forms may start: a file changes nothing, and the policy stops the forms.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-modals allow-forms allow-downloads");

    document.title = `${texts.title}: ${label}`;
    document.body.className = "trial";
    document.body.replaceChildren(
        frame,
        el(
            "aside",
            "",
            el("h1", "", `${texts.title}: ${label}`),
            el("p", "box good", el("strong", "", texts.safe), el("span", "hint", texts.safeHint)),
            state.element,
            rules.length > 0 && el("h2", "", texts.rules),
            rules.length > 0 && el("ol", "", ...ruleRows.values()),
            el("h2", "", texts.log),
            result.element,
            log,
            el("div", "actions", again, copy, checker),
        ),
    );

    return {
        frame,
        showState: state.show,
        showResult: result.show,
        clearLog: () => log.replaceChildren(),
        addRow: (time: string, kind: Kind, text: string, tag: string) => {
            const mark = tag !== "" && el("span", "tag warn", tag);
            log.append(el("li", "", el("time", "", time), el("strong", "", texts.kinds[kind]), el("span", "hint", text), mark));
        },
        showRule: (name: string, outcome: Outcome, ms: number) => {
            const time = texts.seconds(ms);
            const isSilent = "value" in outcome && outcome.value === "undefined";
            const look = "error" in outcome ? "bad" : isSilent || ms >= SLOW_MS ? "warn" : outcome.value === "true" ? "good" : "";
            const text = "error" in outcome ? `${texts.kinds.threw}: ${describe(outcome.error)}` : `${outcome.value} · ${time}`;
            const hints = [isSilent && texts.noAnswer, ms >= SLOW_MS && texts.slow(time)].filter((hint) => hint !== false);
            ruleRows.get(name)?.replaceChildren(el("strong", "", name), el("span", `tag ${look}`, text), ...hints.map((hint) => el("span", "hint", hint)));
        },
    };
}
export type Panel = ReturnType<typeof openPanel>;
