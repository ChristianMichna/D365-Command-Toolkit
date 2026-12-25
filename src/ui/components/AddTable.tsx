/** Lets the user pick a table the solution does not have, and puts it in. */
import { useEffect, useState } from "react";
import type { TableState } from "../../app/tableStore";
import type { Solution, Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";

interface Props {
    solution: Solution;
    tables: Pick<TableState, "missing" | "loadMissing" | "adding">;
    onAdd: (table: Table) => void;
    onBack: () => void;
}

export function AddTable({ solution, tables: { missing, loadMissing, adding }, onAdd, onBack }: Props) {
    const { addTable: m } = useMessages();
    const [picked, setPicked] = useState<Table | null>(null);
    useEffect(() => void loadMissing(solution), [loadMissing, solution]);
    const offered = missing?.solution === solution.id ? missing.tables : { status: "loading" as const };
    const all = offered.status === "ready" ? offered.value : [];
    const mine = adding?.solution === solution.id && adding.table === picked?.name ? adding.state : null;
    const isAdding = mine?.status === "loading";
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
            {mine?.status === "failed" && picked && <LoadState of={mine} what={m.failed(picked.displayName)} onRetry={() => onAdd(picked)} />}
            <div className="buttons">
                <button type="button" className="button" aria-disabled={isAdding} onClick={() => !isAdding && onBack()}>
                    {m.back}
                </button>
                <button
                    type="button"
                    className="button primary"
                    disabled={!picked}
                    aria-disabled={isAdding}
                    onClick={() => picked && !isAdding && onAdd(picked)}
                >
                    {isAdding ? m.adding : m.add}
                </button>
            </div>
        </PickList>
    );
}
