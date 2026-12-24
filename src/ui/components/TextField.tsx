import { useState } from "react";

/** Takes a text over with Enter or when the user goes on elsewhere, so that a word is one step and not every letter. */
export function TextField({
    name,
    value,
    isFresh = false,
    onChange,
}: {
    name: string;
    value: string;
    /** The user has just made this and will want to overwrite the text. */
    isFresh?: boolean;
    onChange: (value: string) => void;
}) {
    /** What the user is typing. Null shows what the draft has, also when it did not take the text over. */
    const [typed, setTyped] = useState<string | null>(null);
    const commit = () => {
        if (typed !== null && typed !== value) onChange(typed);
        setTyped(null);
    };
    return (
        <label>
            <span className="label">{name}</span>
            <input
                className="field"
                autoFocus={isFresh}
                onFocus={isFresh ? (event) => event.target.select() : undefined}
                value={typed ?? value}
                onChange={(event) => setTyped(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                    if (event.key === "Enter") commit();
                    if (event.key === "Escape") setTyped(null);
                }}
            />
        </label>
    );
}
