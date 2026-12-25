import { focusAround } from "../focusAround";
import { Icon } from "./Icon";

/** A small button in a row that moves or goes away with the click. */
export function RowButton({ icon, text, onClick }: { icon: "up" | "close"; text: string; onClick: () => void }) {
    return (
        <button
            type="button"
            className="button bare"
            aria-label={text}
            title={text}
            onClick={(event) => {
                focusAround(event);
                onClick();
            }}
        >
            <Icon name={icon} />
        </button>
    );
}
