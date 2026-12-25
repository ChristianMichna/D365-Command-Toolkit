/** Lets the user choose what a click calls. */
import type { ComponentProps, ReactNode } from "react";
import { useMessages } from "../i18n";
import { DoneButton, Panel } from "./Details";
import { FunctionField } from "./FunctionField";

interface Props extends ComponentProps<typeof FunctionField> {
    button: string;
    onDone: () => void;
    /** What is wrong with the button. */
    children: ReactNode;
}

export function FunctionPicker({ button, onDone, children, ...field }: Props) {
    const { functionPicker: m } = useMessages();
    return (
        <Panel kicker={m.kicker(button)} title={m.title}>
            {children}
            <FunctionField {...field} />
            <DoneButton onDone={onDone} />
        </Panel>
    );
}
