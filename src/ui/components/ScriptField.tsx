/** Lets the user choose the function that says whether a button appears. */
import type { ComponentProps } from "react";
import type { FunctionCall } from "../../core/ribbon/commandEditing";
import type { Demand } from "../../core/ribbon/conditionEditing";
import { FunctionField } from "./FunctionField";
import { NoAnswerField } from "./NoAnswerField";

interface Props extends Pick<ComponentProps<typeof FunctionField>, "location" | "scripts"> {
    /** Null for a new condition. */
    demand: Extract<Demand, { kind: "javascript" }> | null;
    onChange: (demand: Demand) => void;
}

export function ScriptField({ demand, onChange, ...field }: Props) {
    const orUnknown = demand?.orUnknown ?? false;
    const take = ({ library, functionName, parameters = demand?.parameters ?? [] }: FunctionCall) =>
        onChange({ kind: "javascript", library, functionName, parameters, orUnknown });
    return (
        <>
            <FunctionField current={demand} onPick={take} {...field} />
            <NoAnswerField of="javascript" isMet={orUnknown} onChange={demand && ((isMet) => onChange({ ...demand, orUnknown: isMet }))} />
        </>
    );
}
