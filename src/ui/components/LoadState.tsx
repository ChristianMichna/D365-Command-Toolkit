import type { Loadable } from "../../app/ribbonStore";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";

interface Props {
    of: Loadable<unknown>;
    what?: string;
    /** Null when it is no use trying again now. */
    onRetry: (() => void) | null;
    /** What the button says when it does something else than trying again. */
    action?: string;
}

/** Says that something is loading or why it failed; `what` names it where that is not obvious. Shows nothing once the current answer is there. */
export function LoadState({ of, what, onRetry, action }: Props) {
    const m = useMessages().load;
    const outdated = of.status === "ready" && of.outdated;
    if (of.status === "loading" || outdated)
        return (
            <p className="hint" role="status">
                {outdated ? m.refreshing : m.loading}
            </p>
        );
    if (of.status !== "failed") return null;
    return (
        <div className="failure" role="alert">
            {what && <span>{what}</span>}
            {of.reason !== "error" && <span>{m.problems[of.reason]}</span>}
            {of.reason !== "timeLimit" && <span className={of.reason === "error" ? undefined : "secondary"}>{of.message}</span>}
            {onRetry && (
                <button
                    type="button"
                    className="button"
                    onClick={(event) => {
                        focusAround(event);
                        onRetry();
                    }}
                >
                    {action ?? m.retry}
                </button>
            )}
        </div>
    );
}
