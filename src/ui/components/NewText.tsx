import { useId, useState } from "react";
import { fitForXml } from "../../core/xml/xml";
import { focusOutside } from "../focusAround";
import { useMessages } from "../i18n";
import { Problem } from "./Problem";

/** A text something new begins with. It waits until the user says that it is complete, because the panel changes with it and this field goes away. */
export function NewText({
    name,
    required = false,
    problemWith,
    onAdd,
}: {
    name: string;
    required?: boolean;
    /** Says what is wrong with a text that cannot be taken over. */
    problemWith?: (text: string) => string | null;
    onAdd: (text: string) => void;
}) {
    const m = useMessages();
    const [text, setText] = useState("");
    const [problem, setProblem] = useState<string | null>(null);
    const problemId = useId();
    return (
        <form
            className="editor"
            onSubmit={(event) => {
                event.preventDefault();
                if (required && !text.trim()) return;
                const found = problemWith?.(text) ?? null;
                setProblem(found);
                if (found !== null) return;
                focusOutside(event.currentTarget);
                onAdd(text);
            }}
        >
            <label>
                <span className="label">{name}</span>
                <input
                    className="field"
                    required={required}
                    aria-invalid={problem !== null}
                    aria-describedby={problemWith && problemId}
                    value={text}
                    onChange={({ target }) => setText(fitForXml(target.value))}
                    onKeyDown={(event) => {
                        if (event.key !== "Escape" || !text) return;
                        event.preventDefault();
                        setText("");
                    }}
                />
            </label>
            {problemWith && <Problem id={problemId} text={problem} />}
            <button type="submit" className="button">
                {m.conditionEditor.add}
            </button>
        </form>
    );
}
