/** The places of the table and the buttons of the open one. */
import { BAR_LOCATIONS, type BarLocation } from "../../core/ribbon/location";
import type { otherChanges } from "../../core/ribbon/ownChains";
import type { OwnButton } from "../../core/ribbon/ownButtons";
import type { PreviewButton } from "../../core/ribbon/preview";
import { useMessages } from "../i18n";
import type { ChainState, Selection } from "../workspace";
import { Icon } from "./Icon";

interface Props {
    location: BarLocation;
    /** Null until the own ribbon is there: nothing is known about own or other buttons before. */
    own: { buttons: OwnButton[]; chains: ChainState[]; changes: ReturnType<typeof otherChanges>; others: PreviewButton[] } | null;
    selection: Selection | null;
    onLocation: (location: BarLocation) => void;
    onSelect: (selection: Selection) => void;
}

function Row({ id, label, off, ...props }: { id: string; label: string; off: boolean } & Pick<Props, "selection" | "onSelect">) {
    return (
        <button type="button" className={off ? "row off" : "row"} aria-pressed={props.selection?.button === id} onClick={() => props.onSelect({ button: id })}>
            <Icon name="button" />
            <span className="row-text">{label}</span>
            {off && <Icon name="hidden" />}
        </button>
    );
}

export function SideList({ location, own, selection, onLocation, onSelect }: Props) {
    const m = useMessages();
    return (
        <nav className="panel side">
            <div className="segments vertical" role="group" aria-label={m.list.place}>
                {BAR_LOCATIONS.map((each) => (
                    <button key={each} type="button" aria-pressed={each === location} onClick={() => onLocation(each)}>
                        <Icon name={each} />
                        <span className="row-text">{m.places[each].name}</span>
                        {own && <span className="count">{m.list.ownCount(own.buttons.filter((button) => button.location === each).length)}</span>}
                    </button>
                ))}
            </div>
            {own && <Lists {...own} selection={selection} onSelect={onSelect} />}
        </nav>
    );
}

function Lists({ buttons, chains, changes, others, selection, onSelect }: NonNullable<Props["own"]> & Pick<Props, "selection" | "onSelect">) {
    const m = useMessages();
    const elsewhere = buttons.filter((button) => button.location === null);
    const visible = others.filter((button) => button.visibility.visible);
    const hidden = others.filter((button) => !button.visibility.visible);
    const row = ({ control }: PreviewButton, off: boolean) => (
        <Row key={control.id} id={control.id} label={control.label} off={off} selection={selection} onSelect={onSelect} />
    );
    return (
        <>
            <section aria-label={m.list.own}>
                <h2 className="list-title">{m.list.own}</h2>
                {!chains.length && <p className="hint">{m.list.none}</p>}
                {chains.map(({ chain: { button }, status }) => (
                    <Row
                        key={button.id}
                        id={button.id}
                        label={button.label}
                        off={status === "hidden" || status === "missing"}
                        selection={selection}
                        onSelect={onSelect}
                    />
                ))}
            </section>
            {elsewhere.length > 0 && (
                <section aria-label={m.list.elsewhere}>
                    <h2 className="list-title">{m.list.elsewhere}</h2>
                    <ul className="plain">
                        {elsewhere.map((button) => (
                            <li key={button.id}>{button.label}</li>
                        ))}
                    </ul>
                </section>
            )}
            {changes.length > 0 && (
                <section aria-label={m.list.changes}>
                    <h2 className="list-title">{m.list.changes}</h2>
                    <details>
                        <summary>{m.list.withoutButton(changes.length)}</summary>
                        <ul className="plain">
                            {changes.map(({ id, xml }) => {
                                const target = xml.attributes.Location ?? id;
                                return (
                                    <li key={`${xml.name}:${id}`} className="row-text" title={target}>
                                        <span>{target}</span>
                                        <span className="secondary">{m.list.kinds[xml.name] ?? xml.name}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    </details>
                </section>
            )}
            {others.length > 0 && (
                <section aria-label={m.list.others}>
                    <h2 className="list-title">{m.list.others}</h2>
                    {visible.map((button) => row(button, false))}
                    {hidden.length > 0 && (
                        <details>
                            <summary>{m.list.hiddenToo(hidden.length)}</summary>
                            {hidden.map((button) => row(button, true))}
                        </details>
                    )}
                </section>
            )}
        </>
    );
}
