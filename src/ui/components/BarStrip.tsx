/** The visible buttons of a bar, only to look at. */
import type { PreviewButton } from "../../core/ribbon/preview";
import { useMessages } from "../i18n";
import { AppHeader } from "./AppHeader";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";

interface Props {
    buttons: PreviewButton[];
    /** How a button stands out: "own", "new" or "gone". */
    markOf: (id: string) => string | undefined;
    /** The bar at the very top shows no labels. */
    isAtTop?: boolean;
    /** Where it is not the only one. */
    name?: string;
}

export function BarStrip({ buttons, markOf, isAtTop = false, name }: Props) {
    const m = useMessages();
    return (
        <div className={isAtTop ? "bar expanded at-top" : "bar expanded"}>
            {isAtTop && <AppHeader />}
            <ul className="bar-buttons" aria-label={name ?? m.preview.bar}>
                {buttons.flatMap(({ control: { id, icon, label, menu }, visibility }) =>
                    visibility.visible ? (
                        <li key={id} className={markOf(id)} {...(isAtTop && { "aria-label": label, title: label })}>
                            <ButtonIcon icon={icon} />
                            {!isAtTop && label}
                            {menu && !isAtTop && <Icon name="down" size={12} />}
                        </li>
                    ) : (
                        []
                    ),
                )}
            </ul>
        </div>
    );
}
