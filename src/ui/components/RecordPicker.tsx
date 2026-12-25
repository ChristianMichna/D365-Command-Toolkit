/** Lets the preview go by a real record, and by the rights of a user. */
import { useEffect, useRef, useState } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { RecordName } from "../../core/records";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

/** So that not every letter is a search of its own. */
const PAUSE_MS = 250;

interface Finder {
    found: Loadable<RecordName[]>;
    onFind: (text: string) => void;
}

function Search({
    found,
    label,
    first,
    onFind,
    onPick,
    onClose,
}: Finder & {
    label: string;
    /** A choice above the ones found, until the user searches. */
    first?: { name: string; onPick: () => void };
    onPick: (record: RecordName) => void;
    onClose: () => void;
}) {
    const { pickList } = useMessages();
    const [text, setText] = useState("");
    const choice = text ? undefined : first;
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
                placeholder={label}
                aria-label={label}
                autoFocus
                value={text}
                onChange={(event) => setText(event.target.value)}
            />
            <LoadState of={found} onRetry={() => onFind(text)} />
            {(choice || found.status === "ready") && (
                <div className="pick-list">
                    {found.status === "ready" && !found.value.length && <p className="hint">{pickList.nothingFound}</p>}
                    {choice && (
                        <button type="button" className="row" onClick={choice.onPick}>
                            <span className="row-text">{choice.name}</span>
                        </button>
                    )}
                    {found.status === "ready" &&
                        found.value.map((record) => (
                            <button key={record.id} type="button" className="row" onClick={() => onPick(record)}>
                                <span className="row-text">{record.name}</span>
                            </button>
                        ))}
                </div>
            )}
        </div>
    );
}

export interface RecordChoice extends Finder {
    picked: RecordName | null;
    /** On the way to the values of the picked one. */
    loading: Loadable<unknown>;
    onPick: (name: RecordName) => void;
    onLeave: () => void;
    onRetry: () => void;
    /** Whose rights the preview goes by. Null for those of who is signed in. */
    seenBy: Finder & {
        user: RecordName | null;
        rights: Loadable<unknown>;
        onPick: (user: RecordName | null) => void;
        onRetry: () => void;
    };
}

export function RecordPicker({ picked, loading, onPick, onLeave, onRetry, seenBy, ...records }: RecordChoice) {
    const { preview: m } = useMessages();
    const [searching, setSearching] = useState<"record" | "user" | null>(null);
    const opener = useRef<HTMLButtonElement>(null);
    const userOpener = useRef<HTMLButtonElement>(null);
    const close = () => {
        setSearching(null);
        (searching === "user" ? userOpener : opener).current?.focus();
    };
    const seeAs = (user: RecordName | null) => {
        seenBy.onPick(user);
        close();
    };
    const toggle = (what: "record" | "user") => setSearching(searching === what ? null : what);
    return (
        <>
            <div className="record">
                <button
                    ref={opener}
                    type="button"
                    className="button"
                    aria-expanded={searching === "record"}
                    title={picked?.name ?? m.recordHint}
                    onClick={() => toggle("record")}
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
                            setSearching(null);
                            opener.current?.focus();
                        }}
                    >
                        <Icon name="close" />
                    </button>
                )}
            </div>
            {picked && (
                <div className="record">
                    <button
                        ref={userOpener}
                        type="button"
                        className="button"
                        aria-expanded={searching === "user"}
                        title={m.seenByHint}
                        onClick={() => toggle("user")}
                    >
                        <span className="row-text">{m.seenBy(seenBy.user && seenBy.user.name)}</span>
                    </button>
                </div>
            )}
            {searching === "record" && (
                <Search
                    {...records}
                    label={m.findRecord}
                    onPick={(record) => {
                        onPick(record);
                        close();
                    }}
                    onClose={close}
                />
            )}
            {picked && searching === "user" && (
                <Search
                    found={seenBy.found}
                    onFind={seenBy.onFind}
                    label={m.findUser}
                    first={{ name: m.me, onPick: () => seeAs(null) }}
                    onPick={seeAs}
                    onClose={close}
                />
            )}
            {picked && <LoadState of={loading} onRetry={onRetry} />}
            {/* A record that did not load has no rights either. */}
            {picked && loading.status === "ready" && <LoadState of={seenBy.rights} what={m.rightsFailed} onRetry={seenBy.onRetry} />}
        </>
    );
}
