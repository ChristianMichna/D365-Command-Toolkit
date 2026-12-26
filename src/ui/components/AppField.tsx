/** Which apps show a new modern button. Dataverse takes the choice only until the button is published. */
import { useEffect } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { App } from "../../core/apps";
import { useMessages } from "../i18n";
import { Choices } from "./Choices";
import { LoadState } from "./LoadState";

export interface AppChoice {
    /** The name of the only app that shows the button. Null for every app. */
    app: string | null;
    isInSubgrid: boolean;
    /** The apps with the table. */
    apps: Loadable<App[]>;
    load: () => Promise<unknown>;
    /** Whether an app can show everything in the menu of the button. */
    fits: (app: App) => boolean;
    onChange: (app: App | null) => void;
}

export function AppField({ app, isInSubgrid, apps, load, fits, onChange }: AppChoice) {
    const { details: m } = useMessages();
    useEffect(() => void load(), [load]);
    const offered = apps.status === "ready" ? apps.value.filter(fits) : [];
    return (
        <>
            <Choices
                name={m.shownIn}
                look="vertical"
                of={[
                    { text: m.inEveryApp, isChosen: app === null, choose: () => onChange(null) },
                    ...offered.map((each) => ({ text: m.inOneApp(each.name), isChosen: each.name === app, choose: () => onChange(each) })),
                ]}
            />
            <LoadState of={apps} onRetry={() => void load()} />
            <p className="hint">{m.shownInHint}</p>
            {isInSubgrid && <p className="hint">{m.notOnRelatedTab}</p>}
        </>
    );
}
