import { useState } from "react";
import { focusOutside } from "../focusAround";
import { useMessages } from "../i18n";

/** A text something new begins with. It waits until the user says that it is complete, because the panel changes with it and this field goes away. */
export function NewText({ name, onAdd }: { name: string; onAdd: (text: string) => void }) {
    const m = useMessages();
    const [text, setText] = useState("");
    return (
        <form
            className="editor"
            onSubmit={(event) => {
                event.preventDefault();
                focusOutside(event.currentTarget);
                onAdd(text);
            }}
        >
            <label>
                <span className="label">{name}</span>
                <input className="field" value={text} onChange={({ target }) => setText(target.value)} />
            </label>
            <button type="submit" className="button">
                {m.conditionEditor.add}
            </button>
        </form>
    );
}
