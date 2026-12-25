/** Lets the user choose a column and the value it must have. */
import { useEffect, useState } from "react";
import type { Loadable, RibbonState } from "../../app/ribbonStore";
import type { Column } from "../../core/columns";
import type { Demand } from "../../core/ribbon/conditionEditing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";
import { TextField } from "./TextField";

export interface Columns {
    of: Loadable<Column[]>;
    load: RibbonState["loadColumns"];
}

type ValueDemand = Extract<Demand, { kind: "value" }>;

interface Props {
    /** Null for a new condition. */
    demand: ValueDemand | null;
    columns: Columns;
    onChange: (demand: Demand) => void;
}

/** The app knows the status of a record everywhere. */
const ALWAYS_KNOWN = "statecode";

export function ValueField({ demand, columns: { of: columns, load }, onChange }: Props) {
    const { conditionEditor: m } = useMessages();
    /** The column the user has gone to, or null for the list of them. It only counts until the condition changes, also by an undo. */
    const [picked, setPicked] = useState<{ column: string | null; from: ValueDemand | null } | null>(null);
    useEffect(() => void load(), [load]);

    const known = columns.status === "ready" ? columns.value : [];
    const loadState = <LoadState of={columns} onRetry={() => void load()} />;
    const isCurrent = picked && JSON.stringify(picked.from) === JSON.stringify(demand);
    const name = isCurrent ? picked.column : (demand?.column ?? null);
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
                        setPicked({ column: each.name, from: demand });
                    },
                }))}
            >
                {loadState}
            </PickList>
        );

    const column = known.find((each) => each.name === name);
    const current = demand?.column === name ? demand.value : null;
    const isText = columns.status === "ready" && !column?.values;
    const orUnknown = demand?.orUnknown ?? false;
    const choose = (value: string) => {
        if (value === current) return;
        setPicked(null);
        onChange({ kind: "value", column: name, value, orUnknown });
    };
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
                        setPicked({ column: null, from: demand });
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
                            <button
                                key={value}
                                type="button"
                                className="row"
                                aria-pressed={value === current}
                                onClick={(event) => {
                                    // The list goes away once the new condition is there.
                                    if (!demand) focusAround(event);
                                    choose(value);
                                }}
                            >
                                {displayName}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {isText && current === null && <NewText onAdd={choose} />}
            {isText && current !== null && (
                <div className="editor">
                    <TextField name={m.value} value={current} onChange={choose} />
                </div>
            )}
            {name !== ALWAYS_KNOWN && <p className="hint">{m.ifUnknown[orUnknown ? "yes" : "no"]}</p>}
            <p className="hint">{m.followsLater}</p>
        </>
    );
}

/** Waits until the user says that the text is complete, because the condition changes with it. */
function NewText({ onAdd }: { onAdd: (value: string) => void }) {
    const { conditionEditor: m } = useMessages();
    const [text, setText] = useState("");
    return (
        <form
            className="editor"
            onSubmit={(event) => {
                event.preventDefault();
                focusAround(event);
                onAdd(text);
            }}
        >
            <label>
                <span className="label">{m.value}</span>
                <input className="field" value={text} onChange={({ target }) => setText(target.value)} />
            </label>
            <button type="submit" className="button">
                {m.add}
            </button>
        </form>
    );
}
