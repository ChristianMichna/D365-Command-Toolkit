/** Tells somebody without the features for experts that one exists, right where they look for it. */
import type { Feature } from "../../app/settingsStore";
import { useSwitchOn } from "../features";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";

export function FeatureHint({ feature, text }: { feature: Extract<Feature, "languages" | "combining" | "actions">; text: string }) {
    const { switchOn: m } = useMessages();
    const switchOn = useSwitchOn();
    return (
        <div className="editor">
            <p className="hint">{text}</p>
            <button
                type="button"
                className="button"
                onClick={(event) => {
                    focusAround(event);
                    switchOn(feature);
                }}
            >
                {m[feature]}
            </button>
        </div>
    );
}
