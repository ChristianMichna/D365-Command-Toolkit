import type { Loadable } from "../../app/ribbonStore";
import { useMessages } from "../i18n";

/** Says that something is loading or why it failed. Shows nothing once it is there. */
export function LoadState({ of, onRetry }: { of: Loadable<unknown>; onRetry: () => void }) {
    const m = useMessages().load;
    if (of.status === "loading")
        return (
            <p className="hint" role="status">
                {m.loading}
            </p>
        );
    if (of.status !== "failed") return null;
    return (
        <div className="failure" role="alert">
            <span>{of.reason === "timeLimit" ? m.timeLimit : of.message}</span>
            <button type="button" className="button" onClick={onRetry}>
                {m.retry}
            </button>
        </div>
    );
}
