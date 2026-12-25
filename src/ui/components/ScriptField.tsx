/** Lets the user choose the function that says whether a button appears. */
import type { ComponentProps } from "react";
import type { FunctionCall } from "../../core/ribbon/commandEditing";
import type { Demand } from "../../core/ribbon/conditionEditing";
import { useMessages } from "../i18n";
import { FunctionField } from "./FunctionField";

interface Props extends Pick<ComponentProps<typeof FunctionField>, "location" | "scripts"> {
    /** Null for a new condition. */
    demand: Extract<Demand, { kind: "javascript" }> | null;
    onChange: (demand: Demand) => void;
}

export function ScriptField({ demand, onChange, ...field }: Props) {
    const { conditionEditor: m } = useMessages();
    const { parameters: before, orUnknown } = demand ?? { parameters: [], orUnknown: false };
    const take = ({ library, functionName, passes }: FunctionCall) => {
        const parameters = passes === undefined ? before : passes ? [passes] : [];
        onChange({ kind: "javascript", library, functionName, parameters, orUnknown });
    };
    return (
        <>
            <FunctionField current={demand} onPick={take} {...field} />
            <p className="hint">{m.ifNoAnswer[orUnknown ? "yes" : "no"]}</p>
        </>
    );
}
