/** The way to a ribbon: solution, table, place. */
import { useState } from "react";
import type { Loadable, RibbonState } from "../../app/ribbonStore";
import { BAR_LOCATIONS, type BarLocation } from "../../core/ribbon/location";
import type { Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";

const rowsOf = <T,>(loadable: Loadable<T[]>): T[] => (loadable.status === "ready" ? loadable.value : []);

export function StartScreen({ state, onOpen }: { state: RibbonState; onOpen: (table: Table, location: BarLocation) => void }) {
    const m = useMessages();
    const [picked, setPicked] = useState<Table | null>(state.table);
    const { solution, solutions, tables } = state;
    return (
        <main className="start">
            <h1>{m.start.title}</h1>
            <div className="panel start-columns">
                <PickList
                    title={m.start.solutions}
                    search={m.start.findSolution}
                    entries={rowsOf(solutions).map((each) => ({
                        key: each.id,
                        name: each.displayName,
                        technicalName: each.name,
                        selected: each.id === solution?.id,
                        pick: () => {
                            setPicked(null);
                            void state.selectSolution(each);
                        },
                    }))}
                >
                    <LoadState of={solutions} onRetry={() => void state.loadSolutions()} />
                </PickList>
                <PickList
                    key={solution?.id}
                    title={m.start.tables}
                    search={m.start.findTable}
                    entries={rowsOf(tables).map((each) => ({
                        key: each.name,
                        name: each.displayName,
                        technicalName: each.name,
                        selected: each.name === picked?.name,
                        pick: () => setPicked(each),
                    }))}
                >
                    {tables.status === "ready" && !tables.value.length && <p className="hint">{m.start.noTables}</p>}
                    {solution ? <LoadState of={tables} onRetry={() => void state.selectSolution(solution)} /> : <p className="hint">{m.start.pickSolution}</p>}
                </PickList>
                <section className="start-column" aria-label={m.start.place}>
                    <h2>{m.start.place}</h2>
                    <p className="hint">{picked ? m.start.placeHint : m.start.pickTable}</p>
                    <div className="pick-list">
                        {BAR_LOCATIONS.map((location) => (
                            <button key={location} type="button" className="row place" disabled={!picked} onClick={() => picked && onOpen(picked, location)}>
                                <Icon name={location} size={18} />
                                <span className="row-text">
                                    <span>{m.places[location].name}</span>
                                    <span className="secondary">{m.places[location].hint}</span>
                                </span>
                            </button>
                        ))}
                    </div>
                </section>
            </div>
        </main>
    );
}
