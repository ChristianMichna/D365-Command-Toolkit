import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { PANELS, type PanelName } from "../../app/layoutStore";
import { useMessages } from "../i18n";
import { useLayout } from "../layout";

const STEP = 16;
const BIG_STEP = 64;
/** What stays of the part on the other side: enough for a chain, or for a row of the board. */
const RESERVE = { width: 380, height: 160 };

/** The edge between a panel and the part beside it: drag it, use the arrow keys, or double-click for the usual size. */
export function Splitter({ panel, isOver = false }: { panel: PanelName; /** The panel lies over the part beside it. */ isOver?: boolean }) {
    const { layout: m } = useMessages();
    const { min, max, usual } = PANELS[panel];
    const size = useLayout(({ sizes }) => sizes[panel]) ?? usual;
    const resize = useLayout((state) => state.resize);
    const ref = useRef<HTMLDivElement>(null);
    const drag = useRef<{ pointer: number; from: number; start: number; limit: number } | null>(null);
    const isFlat = panel === "preview";
    const isAfter = panel === "preview" || panel === "details";

    /** The user goes on from what they see, which can be less than they have chosen once. */
    const measure = () => {
        const side = isFlat ? "height" : "width";
        const lengthOf = (element?: Element | null) => element?.getBoundingClientRect()[side] ?? 0;
        const [before, after] = [ref.current?.previousElementSibling, ref.current?.nextElementSibling];
        const own = lengthOf(isAfter ? after : before);
        const other = lengthOf(isAfter ? before : after);
        return { start: own || size, limit: own && other ? Math.max(own, own + other - RESERVE[side]) : max };
    };
    const positionOf = (event: PointerEvent) => (isFlat ? event.clientY : event.clientX);
    const direction = isAfter ? -1 : 1;

    const onKeyDown = (event: KeyboardEvent) => {
        const { start, limit } = measure();
        const by = (event.shiftKey ? BIG_STEP : STEP) * direction;
        const next = {
            [isFlat ? "ArrowDown" : "ArrowRight"]: start + by,
            [isFlat ? "ArrowUp" : "ArrowLeft"]: start - by,
            Home: min,
            End: max,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        resize(panel, Math.min(next, limit));
    };
    const onPointerEnd = ({ pointerId }: PointerEvent) => {
        if (drag.current?.pointer === pointerId) drag.current = null;
    };

    return (
        <div
            ref={ref}
            role="separator"
            tabIndex={0}
            className={["splitter", isFlat && "flat", isOver && "over"].filter(Boolean).join(" ")}
            title={m.resize}
            aria-label={m.sizeOf[panel]}
            aria-orientation={isFlat ? "horizontal" : "vertical"}
            aria-valuenow={size}
            aria-valuemin={min}
            aria-valuemax={max}
            onKeyDown={onKeyDown}
            // Otherwise the browser marks the text beside it.
            onMouseDown={(event) => event.preventDefault()}
            onPointerDown={(event) => {
                if (event.button !== 0) return;
                drag.current = { pointer: event.pointerId, from: positionOf(event), ...measure() };
                // The mouse may leave the narrow edge.
                event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
                const { current } = drag;
                if (current?.pointer !== event.pointerId) return;
                resize(panel, Math.min(current.limit, current.start + (positionOf(event) - current.from) * direction));
            }}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onDoubleClick={() => resize(panel, null)}
        />
    );
}
