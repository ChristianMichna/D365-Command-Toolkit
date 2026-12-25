import { useState } from "react";

/** Takes a text over with Enter or when the user goes on elsewhere, so that a word is one step and not every letter. Escape brings the old one back. */
export function TextField({
    name,
    value,
    placeholder,
    isFresh = false,
    onType,
    onChange,
}: {
    name: string;
    value: string;
    placeholder?: string;
    /** The user has just made this and will want to overwrite the text. */
    isFresh?: boolean;
    /** Shows what the user is typing before it is taken over. */
    onType?: (value: string) => void;
    onChange: (value: string) => void;
}) {
    /** What the user is typing, and the text from before. Null shows what the draft has, also when it did not take the text over. */
    const [typed, setTyped] = useState<{ text: string; before: string } | null>(null);
    const finish = (text: string | undefined) => {
        if (text !== undefined && (onType || text !== value)) onChange(text);
        setTyped(null);
    };
    return (
        <label>
            <span className="label">{name}</span>
            <input
                className="field"
                placeholder={placeholder}
                autoFocus={isFresh}
                onFocus={isFresh ? (event) => event.target.select() : undefined}
                value={typed?.text ?? value}
                onChange={({ target }) => {
                    setTyped({ text: target.value, before: typed?.before ?? value });
                    onType?.(target.value);
                }}
                onBlur={() => finish(typed?.text)}
                onKeyDown={(event) => {
                    if (event.key === "Enter") finish(typed?.text);
                    if (event.key === "Escape") finish(typed?.before);
                }}
            />
        </label>
    );
}
