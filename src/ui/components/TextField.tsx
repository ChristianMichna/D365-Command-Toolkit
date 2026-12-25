import { useId, useState } from "react";
import { fitForXml } from "../../core/xml/xml";
import { useFollowing } from "../useFollowing";
import { Problem } from "./Problem";

/** Takes a text over with Enter or when the user goes on elsewhere, so that a word is one step and not every letter. Escape brings the old one back. */
export function TextField({
    name,
    value,
    placeholder,
    isFresh = false,
    problemWith,
    onType,
    onChange,
}: {
    name: string;
    value: string;
    placeholder?: string;
    /** The user has just made this and will want to overwrite the text. */
    isFresh?: boolean;
    /** Says what is wrong with a text that cannot be taken over. The user can go on with it then. */
    problemWith?: (value: string) => string | null;
    /** Shows what the user is typing before it is taken over. */
    onType?: (value: string) => void;
    onChange: (value: string) => void;
}) {
    /** What the user is typing, and the text from before. Null shows what the draft has, also when it did not take the text over. */
    const [typed, setTyped] = useState<{ text: string; before: string } | null>(null);
    /** A text with a problem. It belongs to the value it was meant for, and goes away with it. */
    const [refused, setRefused] = useFollowing<string | null>(null, [value]);
    const problem = refused === null ? null : (problemWith?.(refused) ?? null);
    const problemId = useId();
    const finish = (text: string | undefined) => {
        if (text === undefined) return;
        setTyped(null);
        const isRefused = text !== value && Boolean(problemWith?.(text));
        setRefused(isRefused ? text : null);
        if (!isRefused && (onType || text !== value)) onChange(text);
    };
    return (
        <>
            <label>
                <span className="label">{name}</span>
                <input
                    className="field"
                    placeholder={placeholder}
                    autoFocus={isFresh}
                    onFocus={isFresh ? (event) => event.target.select() : undefined}
                    aria-invalid={problem !== null}
                    aria-describedby={problemWith && problemId}
                    value={typed?.text ?? refused ?? value}
                    onChange={({ target }) => {
                        const text = fitForXml(target.value);
                        setTyped({ text, before: typed?.before ?? value });
                        onType?.(text);
                    }}
                    onBlur={() => finish(typed?.text)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter") finish(typed?.text);
                        if (event.key !== "Escape" || (typed === null && refused === null)) return;
                        // It only stands for the text, not for whatever lies around the field.
                        event.preventDefault();
                        setRefused(null);
                        finish(typed?.before);
                    }}
                />
            </label>
            {problemWith && <Problem id={problemId} text={problem} />}
        </>
    );
}
