/** Lets the user choose a column and the value it must have. */
import { useEffect } from "react";
import type { Loadable, RibbonState } from "../../app/ribbonStore";
import type { Column } from "../../core/columns";
import type { SingleDemand } from "../../core/ribbon/conditionEditing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { useFollowing } from "../useFollowing";
import { LoadState } from "./LoadState";
import { NewText } from "./NewText";
import { NoAnswerField } from "./NoAnswerField";
import { PickList } from "./PickList";
import { TextField } from "./TextField";

export interface Columns {
    of: Loadable<Column[]>;
    load: RibbonState["loadColumns"];
}

type ValueDemand = Extract<SingleDemand, { kind: "value" }>;

interface Props {
    /** Null for a new condition. */
    demand: ValueDemand | null;
    columns: Columns;
    onChange: (demand: SingleDemand) => void;
}

/** The app knows the status of a record everywhere. */
const ALWAYS_KNOWN = "statecode";

export function ValueField({ demand, columns: { of: columns, load }, onChange }: Props) {
    const { conditionEditor: m } = useMessages();
    /** Null for the list of them. */
    const [name, setName] = useFollowing(demand?.column ?? null, demand);
    const isIdle = columns.status === "idle";
    useEffect(() => {
        if (isIdle) void load();
    }, [isIdle, load]);

    const known = columns.status === "ready" ? columns.value : [];
    const loadState = <LoadState of={columns} onRetry={() => void load()} />;
    if (name === null)
        return (
            <PickList
                title={m.column}
                search={m.findColumn}
                entries={known.map((each) => ({
                    key: each.name,
                    name: each.displayName,
                    technicalName: each.name,
                    selected: each.name === demand?.column,
                    pick: (event) => {
                        focusAround(event);
                        setName(each.name);
                    },
                }))}
            >
                {loadState}
            </PickList>
        );

    const column = known.find((each) => each.name === name);
    const current = demand?.column === name ? demand.value : null;
    const isText = columns.status === "ready" && !column?.values;
    const { orUnknown = false, inverted = false } = demand ?? {};
    const choose = (value: string) => value !== current && onChange({ kind: "value", column: name, value, orUnknown, inverted });
    return (
        <>
            <div className="picked-file">
                <span className="label">{m.column}</span>
                {column && <span>{column.displayName}</span>}
                <span className="technical">{name}</span>
                <button
                    type="button"
                    className="button"
                    onClick={(event) => {
                        focusAround(event);
                        setName(null);
                    }}
                >
                    {m.otherColumn}
                </button>
            </div>
            {loadState}
            {column?.values && (
                <div className="editor" role="group" aria-label={m.value}>
                    <span className="label">{m.value}</span>
                    <div className="pick-list">
                        {column.values.map(({ value, displayName }) => (
                            <button key={value} type="button" className="row" aria-pressed={value === current} onClick={() => choose(value)}>
                                {displayName}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {isText && current === null && <NewText name={m.value} onAdd={choose} />}
            {isText && current !== null && (
                <div className="editor">
                    <TextField name={m.value} value={current} onChange={choose} />
                </div>
            )}
            {name !== ALWAYS_KNOWN && (
                <NoAnswerField
                    of="value"
                    isMet={orUnknown}
                    onChange={current === null ? null : (isMet) => onChange({ kind: "value", column: name, value: current, orUnknown: isMet, inverted })}
                />
            )}
            <p className="hint">{m.followsLater}</p>
        </>
    );
}
