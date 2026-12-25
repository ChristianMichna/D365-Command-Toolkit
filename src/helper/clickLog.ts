/** Keeps the log of the last click on the button, and says how it went. */
import { newClick, resultOf, type Click } from "./click";
import { describe, type Call, type Ended } from "./functions";
import type { Panel } from "./panel";
import type { Kind, Texts } from "./texts";

const SILENT_AFTER_MS = 3000;
const LOOKS = { running: "", failed: "bad", silent: "warn", clean: "good" } as const;

/**
 * The app runs in a frame here, and the browser does not let a script lead the window around it to another page. In the app itself that would work.
 * The answer is the address, as far as the browser names it, or null for any other error.
 */
function pageKept(error: unknown): string | null {
    const { name, message } = Object(error) as Partial<Error>;
    if (name !== "SecurityError" || !/navigat/i.test(message ?? "")) return null;
    return /'((?:https?|mailto|tel):[^']*)'/.exec(message ?? "")?.[1] ?? "";
}

/** Whether something may as well be about what the user does by now. While a function of the button is running, it is about the button. */
const isLater = ({ isOver, running }: Click) => isOver && running === 0;

/** `functions` are those the click should run. */
export function clickLog(label: string, functions: readonly string[], panel: Panel, texts: Texts) {
    let click: Click | null = null;
    /** Something was blocked since the page is open. A script may stumble over that much later. */
    let hasSteppedIn = false;

    const settle = () => {
        if (!click) return;
        const { held, heldLater, hasFailedLater, isDoubtful, missing } = click;
        const result = resultOf(click, functions);
        const isClean = result === "clean";
        const wouldHappen = held.size > 0 && texts.held([...held].join(", "));
        const hints = [
            isClean && wouldHappen && `${texts.results.clean}.`,
            result === "failed" && isDoubtful && texts.doubtful,
            result === "silent" && texts.silent([...missing].join(", ")),
            !isClean && wouldHappen,
            heldLater.size > 0 && texts.heldLater([...heldLater].join(", ")),
            hasFailedLater && texts.failedLater,
        ];
        // What it would have done says more than that nothing went wrong.
        const title = (isClean && wouldHappen) || texts.results[result];
        panel.showResult(isClean && (wouldHappen || hasFailedLater) ? "warn" : LOOKS[result], title, hints.filter(Boolean).join(" "));
    };
    const row = (kind: Kind, text: string, tag = "") => {
        if (!click) return;
        const time = texts.seconds(performance.now() - click.startedAt);
        click.lines.push([time, texts.kinds[kind], text, tag].filter(Boolean).join("  "));
        panel.addRow(time, kind, text, tag);
    };
    const hold = (kind: Kind, text: string, { isAnswered = false, later = click !== null && isLater(click) } = {}) => {
        hasSteppedIn = true;
        if (!click) return;
        row(kind, text, texts.blockedTag);
        if (isAnswered && !click.hasMadeUp) row("madeUp", texts.madeUp);
        click.hasMadeUp ||= isAnswered;
        (later ? click.heldLater : click.held).add(texts.kinds[kind]);
        settle();
    };
    const fail = (kind: Kind, error: unknown, name = "") => {
        // What comes out of a function of the button is about the button, whenever it comes.
        const later = kind === "error" && click !== null && isLater(click);
        const page = pageKept(error);
        // In the app the user would be on that page by now, and the script behind them.
        if (page !== null) return hold("opened", page, { later });
        if (click && later) click.hasFailedLater = true;
        else if (click && !click.hasFailed) Object.assign(click, { hasFailed: true, isDoubtful: hasSteppedIn });
        row(kind, `${name}${describe(error)}`);
        settle();
    };

    return {
        row,
        isOpen: () => click !== null,
        text: () => [label, ...(click?.lines ?? [])].join("\n"),
        clicked: () => {
            const mine = (click = newClick(functions));
            panel.clearLog();
            row("click", label);
            settle();
            setTimeout(() => {
                mine.isOverdue = true;
                settle();
            }, SILENT_AFTER_MS);
        },
        /** The user does something in the app. Early on, that may still be about the button. */
        wentOn: () => {
            if (click?.isOverdue && !click.running) click.isOver = true;
        },
        /** The user has gone on to something else in the bar. */
        clickedOther: (text: string) => {
            if (!click) return;
            row("clickOther", text);
            click.isOver = true;
        },
        /** Something was blocked. `isAnswered` tells whether the script believes that it worked. */
        hold,
        /** An error outside of the functions of the button. */
        failed: (error: unknown) => fail("error", error),
        started: (call: Call): Ended => {
            const mine = click;
            if (!mine) return () => {};
            row("started", [call.name, call.args.length > 0 && texts.gets(call.args.join(", "))].filter(Boolean).join(", "));
            mine.running++;
            mine.missing.delete(call.name);
            settle();
            return (outcome, ms) => {
                mine.running--;
                // The log shows a newer click by now.
                if (mine !== click) return;
                if ("error" in outcome) return fail("threw", outcome.error, `${call.name}: `);
                const time = texts.seconds(ms);
                row("ended", `${call.name}, ${outcome.value === "undefined" ? time : texts.returns(outcome.value, time)}`);
                settle();
            };
        },
    };
}
export type ClickLog = ReturnType<typeof clickLog>;
