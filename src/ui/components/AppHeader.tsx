import { HEADER_BUTTONS, HEADER_ICONS } from "../../core/ribbon/icon";
import { useMessages } from "../i18n";
import { ButtonIcon } from "./ButtonIcon";

/** What the app itself puts at the very top. The ribbon knows nothing of it. */
export function AppHeader() {
    const { atTop: m } = useMessages().preview;
    return (
        <>
            <strong>Power Apps</strong>
            <span className="app-name">{m.appName}</span>
            {HEADER_BUTTONS.map((name) => (
                <span key={name} className="app-button" role="img" aria-label={m.buttons[name]} title={m.buttons[name]}>
                    <ButtonIcon icon={HEADER_ICONS[name]} />
                </span>
            ))}
        </>
    );
}
