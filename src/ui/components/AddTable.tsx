/** Lets the user pick a table the solution does not have, and puts it in. */
import { useEffect, useRef, useState } from "react";
import type { TableState } from "../../app/tableStore";
import type { Solution, Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";

interface Props {
    solution: Solution;
    tables: Pick<TableState, "missing" | "loadMissing" | "adding">;
    /** Whether the solution has it now. */
    onAdd: (table: Table) => Promise<boolean>;
    /** @param added Null when the user leaves without a table. */
    onLeave: (added: Table | null) => void;
}

export function AddTable({ solution, tables: { missing, loadMissing, adding }, onAdd, onLeave }: Props) {
    const { addTable: m } = useMessages();
    const [picked, setPicked] = useState<Table | null>(null);
    useEffect(() => void loadMissing(solution), [loadMissing, solution]);
    const offered = missing?.solution === solution.id ? missing.tables : { status: "loading" as const };
    const all = offered.status === "ready" ? offered.value : [];
    // One goes at a time, also when it goes into another solution.
    const isAdding = adding?.state.status === "loading";
    const own = adding?.solution === solution.id ? adding : null;
    // The user may have gone to another solution before the table has arrived in this one.
    const isOpen = useRef(false);
    useEffect(() => {
        isOpen.current = true;
        return () => void (isOpen.current = false);
    }, []);
    const add = (table: Table) => void onAdd(table).then((isThere) => isThere && isOpen.current && onLeave(table));
    return (
        <PickList
            title={m.title}
            search={m.search}
            isFresh
            entries={all.map((table) => ({
                key: table.name,
                name: table.displayName,
                technicalName: table.name,
                selected: table.name === picked?.name,
                pick: () => setPicked(table),
            }))}
        >
            <p className="hint">{m.hint}</p>
            <LoadState of={offered} onRetry={() => void loadMissing(solution)} />
            {offered.status === "ready" && !all.length && <p className="hint">{m.none}</p>}
            {own?.state.status === "failed" && <LoadState of={own.state} what={m.failed(own.table.displayName)} onRetry={() => add(own.table)} />}
            <div className="buttons">
                <button type="button" className="button" aria-disabled={isAdding && own !== null} onClick={() => !(isAdding && own) && onLeave(null)}>
                    {m.back}
                </button>
                <button type="button" className="button primary" disabled={!picked} aria-disabled={isAdding} onClick={() => picked && !isAdding && add(picked)}>
                    {isAdding ? m.adding : m.add}
                </button>
            </div>
        </PickList>
    );
}
