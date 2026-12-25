/** Tells somebody without the features for experts that "or" and "not" exist, right where they look for them. */
import { useSwitchOn } from "../features";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";

export function CombiningHint({ text }: { text: string }) {
    const { conditionEditor: m } = useMessages();
    const switchOn = useSwitchOn();
    return (
        <div className="editor">
            <p className="hint">{text}</p>
            <button
                type="button"
                className="button"
                onClick={(event) => {
                    focusAround(event);
                    switchOn("combining");
                }}
            >
                {m.combine}
            </button>
        </div>
    );
}
