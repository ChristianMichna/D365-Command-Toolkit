/** The visible buttons of a bar, only to look at. */
import type { PreviewButton } from "../../core/ribbon/preview";
import { useMessages } from "../i18n";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";

interface Props {
    buttons: PreviewButton[];
    /** How a button stands out: "own", "new" or "gone". */
    markOf: (id: string) => string | undefined;
    /** Where it is not the only one. */
    name?: string;
}

export function BarStrip({ buttons, markOf, name }: Props) {
    const m = useMessages();
    return (
        <div className="bar expanded">
            <ul className="bar-buttons" aria-label={name ?? m.preview.bar}>
                {buttons.flatMap(({ control: { id, icon, label, menu }, visibility }) =>
                    visibility.visible ? (
                        <li key={id} className={markOf(id)}>
                            <ButtonIcon icon={icon} />
                            {label}
                            {menu && <Icon name="down" size={12} />}
                        </li>
                    ) : (
                        []
                    ),
                )}
            </ul>
        </div>
    );
}
