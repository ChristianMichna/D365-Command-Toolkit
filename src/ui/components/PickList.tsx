import { useState, type MouseEvent, type ReactNode } from "react";
import { useMessages } from "../i18n";

interface Entry {
    key: string;
    name: string;
    technicalName: string;
    selected: boolean;
    pick: (event: MouseEvent) => void;
}

/** Nobody reads a longer list. The search finds the rest. */
const MOST = 200;

/** A list with a search field that also finds technical names. */
export function PickList({ title, search, entries, children }: { title: string; search: string; entries: Entry[]; children: ReactNode }) {
    const { pickList: m } = useMessages();
    const [text, setText] = useState("");
    const found = entries.filter((entry) => `${entry.name}\n${entry.technicalName}`.toLowerCase().includes(text.trim().toLowerCase()));
    return (
        <section className="start-column" aria-label={title}>
            <h2>{title}</h2>
            <input type="search" className="field" placeholder={search} aria-label={search} value={text} onChange={(event) => setText(event.target.value)} />
            {children}
            {entries.length > 0 && !found.length && <p className="hint">{m.nothingFound}</p>}
            <div className="pick-list">
                {found.slice(0, MOST).map((entry) => (
                    <button key={entry.key} type="button" className="row" title={entry.name} aria-pressed={entry.selected} onClick={entry.pick}>
                        <span className="row-text">
                            <span>{entry.name}</span>
                            {entry.technicalName !== entry.name && <span className="technical">{entry.technicalName}</span>}
                        </span>
                    </button>
                ))}
            </div>
            {found.length > MOST && <p className="hint">{m.more(found.length - MOST)}</p>}
        </section>
    );
}
