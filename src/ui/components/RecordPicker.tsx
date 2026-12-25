/** Lets the preview go by a real record. */
import { useEffect, useRef, useState } from "react";
import type { RecordState } from "../../app/recordStore";
import type { Loadable } from "../../app/ribbonStore";
import type { RecordName } from "../../core/records";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

/** So that not every letter is a search of its own. */
const PAUSE_MS = 250;

function RecordSearch({
    found,
    onFind,
    onPick,
    onClose,
}: {
    found: RecordState["found"];
    onFind: (text: string) => void;
    onPick: (name: RecordName) => void;
    onClose: () => void;
}) {
    const { preview: m, pickList } = useMessages();
    const [text, setText] = useState("");
    const field = useRef<HTMLInputElement>(null);
    const find = useRef(onFind);
    useEffect(() => {
        find.current = onFind;
    });
    useEffect(() => {
        const timer = setTimeout(() => find.current(text), text ? PAUSE_MS : 0);
        return () => clearTimeout(timer);
    }, [text]);
    return (
        <div
            className="record-search"
            onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                if (!text) return onClose();
                setText("");
                // The list changes, and what the user was at may go away.
                field.current?.focus();
            }}
        >
            <input
                ref={field}
                type="search"
                className="field"
                placeholder={m.findRecord}
                aria-label={m.findRecord}
                autoFocus
                value={text}
                onChange={(event) => setText(event.target.value)}
            />
            <LoadState of={found} onRetry={() => onFind(text)} />
            {found.status === "ready" && (
                <div className="pick-list">
                    {!found.value.length && <p className="hint">{pickList.nothingFound}</p>}
                    {found.value.map((record) => (
                        <button key={record.id} type="button" className="row" onClick={() => onPick(record)}>
                            <span className="row-text">{record.name}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export interface RecordChoice {
    found: RecordState["found"];
    picked: RecordName | null;
    /** On the way to the values of the picked one. */
    loading: Loadable<unknown>;
    onFind: (text: string) => void;
    onPick: (name: RecordName) => void;
    onLeave: () => void;
    onRetry: () => void;
}

export function RecordPicker({ found, picked, loading, onFind, onPick, onLeave, onRetry }: RecordChoice) {
    const { preview: m } = useMessages();
    const [isSearching, setIsSearching] = useState(false);
    const opener = useRef<HTMLButtonElement>(null);
    const close = () => {
        setIsSearching(false);
        opener.current?.focus();
    };
    return (
        <>
            <div className="record">
                <button
                    ref={opener}
                    type="button"
                    className="button"
                    aria-expanded={isSearching}
                    title={picked?.name ?? m.recordHint}
                    onClick={() => setIsSearching(!isSearching)}
                >
                    <span className="row-text">{picked ? m.record(picked.name) : m.realRecord}</span>
                </button>
                {picked && (
                    <button
                        type="button"
                        className="button"
                        aria-label={m.withoutRecord}
                        title={m.withoutRecord}
                        onClick={() => {
                            onLeave();
                            close();
                        }}
                    >
                        <Icon name="close" />
                    </button>
                )}
            </div>
            {isSearching && (
                <RecordSearch
                    found={found}
                    onFind={onFind}
                    onPick={(record) => {
                        onPick(record);
                        close();
                    }}
                    onClose={close}
                />
            )}
            {picked && <LoadState of={loading} onRetry={onRetry} />}
        </>
    );
}
