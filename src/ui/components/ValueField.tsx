/** Lets the user choose a column and the value it must have. */
import { useEffect, useState } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import type { Demand } from "../../core/ribbon/conditionEditing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";
import { TextField } from "./TextField";

export type Columns = Pick<RibbonState, "columns" | "loadColumns">;

interface Props extends Columns {
    /** Null for a new condition. */
    demand: Extract<Demand, { kind: "value" }> | null;
    onChange: (demand: Demand) => void;
}

/** The app knows the status of a record everywhere. */
const ALWAYS_LOADED = "statecode";

export function ValueField({ demand, columns, loadColumns, onChange }: Props) {
    const { conditionEditor: m } = useMessages();
    const [name, setName] = useState(demand?.column ?? null);
    useEffect(() => void loadColumns(), [loadColumns]);

    const known = columns.status === "ready" ? columns.value : [];
    const load = <LoadState of={columns} onRetry={() => void loadColumns()} />;
    if (name === null)
        return (
            <PickList
                title={m.column}
                search={m.findColumn}
                entries={known.map((each) => ({
                    key: each.name,
                    name: each.displayName,
                    technicalName: each.name,
                    selected: false,
                    pick: (event) => {
                        focusAround(event);
                        setName(each.name);
                    },
                }))}
            >
                {load}
            </PickList>
        );

    const column = known.find((each) => each.name === name);
    const current = demand?.column === name ? demand.value : null;
    const choose = (value: string) => value !== current && onChange({ kind: "value", column: name, value });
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
            {load}
            {column?.values ? (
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
            ) : (
                <div className="editor">
                    <TextField name={m.value} value={current ?? ""} onChange={choose} />
                </div>
            )}
            {name !== ALWAYS_LOADED && <p className="hint">{m.mustBeLoaded}</p>}
            <p className="hint">{m.followsLater}</p>
        </>
    );
}
