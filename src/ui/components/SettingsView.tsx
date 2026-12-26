/** How much of the tool the user wants to see. */
import type { ReactNode } from "react";
import { FEATURES, isShown, type Feature, type SettingsState } from "../../app/settingsStore";
import { useMessages } from "../i18n";

const GROUP_OF: Record<Feature, "daily" | "rare"> = {
    languages: "daily",
    combining: "daily",
    actions: "daily",
    trial: "daily",
    technicalNames: "daily",
    classicButtons: "rare",
    noAnswer: "rare",
};
const featuresIn = (group: "daily" | "rare") => FEATURES.filter((feature) => GROUP_OF[feature] === group);

interface Props {
    settings: SettingsState;
    onDone: () => void;
    /** Stands below the features. */
    children: ReactNode;
}

export function SettingsView({ settings, onDone, children }: Props) {
    const { settings: m } = useMessages();
    const { features } = settings;
    const modes = [
        { ...m.simple, isOn: !features.length, choose: () => settings.show([]) },
        { ...m.expert, isOn: features === "all", choose: () => settings.show("all") },
    ];
    return (
        <main className="panel settings">
            <div>
                <h1>{m.title}</h1>
                <p className="hint">{m.hint}</p>
            </div>
            {settings.failure !== null && (
                <p className="failure" role="alert">
                    {m.notKept} {settings.failure}
                </p>
            )}
            <div className="modes">
                {modes.map(({ name, hint, isOn, choose }) => (
                    <button key={name} type="button" className="mode" aria-pressed={isOn} onClick={choose}>
                        <strong>
                            {name} {isOn && <span className="pill">{m.active}</span>}
                        </strong>
                        <span className="hint">{hint}</span>
                    </button>
                ))}
            </div>
            <div className="feature-groups">
                {(["daily", "rare"] as const).map((group) => (
                    <section key={group}>
                        <h2>{m.groups[group]}</h2>
                        {featuresIn(group).map((feature) => {
                            const { name, hint, term } = m.features[feature];
                            return (
                                <button
                                    key={feature}
                                    type="button"
                                    role="switch"
                                    className="feature"
                                    aria-checked={isShown(settings, feature)}
                                    aria-label={name}
                                    onClick={() => settings.toggle(feature)}
                                >
                                    <span className="row-text wrap">
                                        <strong>{name}</strong>
                                        <span className="secondary">{hint}</span>
                                    </span>
                                    <span className="technical">{term}</span>
                                    <span className="switch" />
                                </button>
                            );
                        })}
                    </section>
                ))}
            </div>
            {children}
            <button type="button" className="button primary" onClick={onDone}>
                {m.done}
            </button>
        </main>
    );
}
