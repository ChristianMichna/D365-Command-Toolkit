/** Lets the user choose what a click does. */
import { useRef, useState, type ReactNode } from "react";
import { addressIn, type NewAction } from "../../core/ribbon/commandEditing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Action } from "../../core/ribbon/ownChains";
import { useFeature } from "../features";
import { focusAround, focusOutside } from "../focusAround";
import { useMessages } from "../i18n";
import { shortFunction } from "../ribbonText";
import { DoneButton, Panel } from "./Details";
import { FeatureHint } from "./FeatureHint";
import { FunctionField, type Scripts } from "./FunctionField";
import { Icon } from "./Icon";
import { NewText } from "./NewText";
import { RowButton } from "./RowButton";
import { TextField } from "./TextField";

const nameOf = (action: Action) => (action.kind === "javascript" ? shortFunction(action.functionName) : action.kind === "url" ? action.address : action.name);

interface FieldProps {
    kind: NewAction["kind"];
    /** Null for a new one. */
    action: Action | null;
    location: BarLocation;
    scripts: Scripts;
    onPick: (action: NewAction) => void;
}

function ActionField({ kind, action, location, scripts, onPick }: FieldProps) {
    const { actionPicker: m } = useMessages();
    if (kind === "javascript") {
        const current = action?.kind === "javascript" ? action : null;
        return <FunctionField location={location} current={current} scripts={scripts} onPick={(call) => onPick({ kind, ...call })} />;
    }
    const field = {
        name: m.address,
        problemWith: (text: string) => (addressIn(text) === null ? m.noAddress : null),
    };
    const take = (text: string) => {
        const address = addressIn(text);
        if (address !== null) onPick({ kind, address });
    };
    return (
        <div className="editor">
            {action?.kind === "url" ? <TextField {...field} value={action.address} onChange={take} /> : <NewText {...field} required onAdd={take} />}
            <p className="hint">{m.addressHint}</p>
        </div>
    );
}

/** Asks for the kind first, because a function and an address have nothing in common. */
function AddAction({ onPick, ...field }: Pick<FieldProps, "location" | "scripts" | "onPick">) {
    const { actionPicker: m } = useMessages();
    const [kind, setKind] = useState<NewAction["kind"] | null>(null);
    const fields = useRef<HTMLDivElement>(null);
    if (kind)
        return (
            <div ref={fields} className="fields">
                <ActionField
                    {...field}
                    kind={kind}
                    action={null}
                    onPick={(action) => {
                        // What has been clicked goes away once the action is there.
                        focusOutside(fields.current);
                        onPick(action);
                    }}
                />
            </div>
        );
    return (["javascript", "url"] as const).map((each) => (
        <button
            key={each}
            type="button"
            className="condition offer"
            onClick={(event) => {
                focusAround(event);
                setKind(each);
            }}
        >
            <Icon name="plus" />
            <span className="row-text wrap">
                <span>{m.kinds[each].title}</span>
                <span className="secondary">{m.kinds[each].hint}</span>
            </span>
        </button>
    ));
}

interface Props {
    button: string;
    location: BarLocation;
    actions: Action[];
    scripts: Scripts;
    onSet: (place: number, action: NewAction) => void;
    onRemove: (place: number) => void;
    onMoveUp: (place: number) => void;
    onDone: () => void;
    /** What is wrong with the button. */
    children: ReactNode;
}

export function ActionPicker({ button, actions, onDone, children, ...rest }: Props) {
    const { actionPicker: m } = useMessages();
    const [first] = actions;
    const isSimple = actions.length < 2 && (!first || first.kind === "javascript");
    const canDoSeveral = useFeature("actions");
    return (
        <Panel kicker={m.kicker(button)} title={canDoSeveral || !isSimple ? m.title : m.kinds.javascript.title}>
            {children}
            {canDoSeveral ? (
                <Several actions={actions} {...rest} />
            ) : (
                <>
                    {isSimple && (
                        <ActionField
                            kind="javascript"
                            action={first ?? null}
                            location={rest.location}
                            scripts={rest.scripts}
                            onPick={(action) => rest.onSet(0, action)}
                        />
                    )}
                    <FeatureHint feature="actions" text={isSimple ? m.moreHint : m.forExperts} />
                </>
            )}
            <DoneButton onDone={onDone} />
        </Panel>
    );
}

function Several({ actions, location, scripts, onSet, onRemove, onMoveUp }: Omit<Props, "button" | "onDone" | "children">) {
    const { actionPicker: m } = useMessages();
    const [chosen, setChosen] = useState(0);
    const [isAdding, setIsAdding] = useState(false);
    // An undo may have taken it away.
    const index = Math.min(chosen, actions.length - 1);
    const current = actions[index];
    const look = (at: number) => {
        setIsAdding(false);
        setChosen(at);
    };
    const add = (
        <AddAction
            location={location}
            scripts={scripts}
            onPick={(action) => {
                look(actions.length);
                onSet(actions.length, action);
            }}
        />
    );
    if (!current) return add;
    return (
        <>
            {/* What is there already stays in sight while the user adds something. */}
            {(actions.length > 1 || isAdding) && (
                <section className="editor" aria-label={m.inTurn}>
                    <span className="label">{m.inTurn}</span>
                    <ol className="parameters">
                        {actions.map((action, at) => {
                            const name = nameOf(action);
                            return (
                                <li key={at}>
                                    <button type="button" className="row" aria-pressed={at === index && !isAdding} onClick={() => look(at)}>
                                        <span className="row-text wrap">{name}</span>
                                    </button>
                                    {at > 0 && (
                                        <RowButton
                                            icon="up"
                                            text={m.earlier(at + 1, name)}
                                            onClick={() => {
                                                look(at - 1);
                                                onMoveUp(at);
                                            }}
                                        />
                                    )}
                                    <RowButton
                                        icon="close"
                                        text={m.remove(at + 1, name)}
                                        onClick={() => {
                                            if (at < index) setChosen(index - 1);
                                            onRemove(at);
                                        }}
                                    />
                                </li>
                            );
                        })}
                    </ol>
                    <p className="hint">{m.inTurnHint}</p>
                    {actions.filter(({ kind }) => kind === "url").length > 1 && <p className="notice">{m.sameWindow}</p>}
                </section>
            )}
            {!isAdding &&
                (current.kind === "other" ? (
                    <p className="hint">{m.other(current.name)}</p>
                ) : (
                    <ActionField
                        key={`${index} of ${actions.length}`}
                        kind={current.kind}
                        action={current}
                        location={location}
                        scripts={scripts}
                        onPick={(action) => onSet(index, action)}
                    />
                ))}
            <section className="editor" aria-label={m.add}>
                <button type="button" className="button" aria-expanded={isAdding} onClick={() => setIsAdding(!isAdding)}>
                    <Icon name={isAdding ? "up" : "plus"} />
                    {m.add}
                </button>
                {isAdding && add}
            </section>
        </>
    );
}
