/** What a condition asks for, the way the user can change it. */
import { useState } from "react";
import { FORM_STATE_DEMANDS, type ConditionChange, type Demand } from "../../core/ribbon/conditionEditing";
import { PRIVILEGES } from "../../core/ribbon/conditions";
import type { BarLocation } from "../../core/ribbon/location";
import { useMessages } from "../i18n";
import { checkText } from "../ribbonText";
import { TextField } from "./TextField";
import { ValueField, type Columns } from "./ValueField";
import type { Scripts } from "./FunctionField";
import { ScriptField } from "./ScriptField";

interface Choice {
    text: string;
    isChosen: boolean;
    choose: () => void;
}

interface ChoicesProps {
    name: string;
    of: Choice[];
    look?: string;
    /** A click leaves the keyboard where it is, so that a text the user is typing is not taken over yet. */
    keepsFocus?: boolean;
}

const Choices = ({ name, of, look = "", keepsFocus = false }: ChoicesProps) => (
    <div className="editor" role="group" aria-label={name} onMouseDown={keepsFocus ? (event) => event.preventDefault() : undefined}>
        <span className="label">{name}</span>
        <div className={`segments ${look}`}>
            {of.map(({ text, isChosen, choose }) => (
                <button key={text} type="button" aria-pressed={isChosen} onClick={() => isChosen || choose()}>
                    {text}
                </button>
            ))}
        </div>
    </div>
);

type SelectionDemand = Extract<Demand, { kind: "selection" }>;
/** The numbers of rows most buttons ask for. Null for no limit. */
const USUAL: Array<[minimum: number, maximum: number | null]> = [
    [1, 1],
    [1, null],
    [0, 0],
    [0, null],
];

function SelectionField({ demand, onChange }: { demand: SelectionDemand; onChange: (demand: Demand) => void }) {
    const { checks, conditionEditor: m } = useMessages();
    const { minimum, maximum } = demand;
    const numberIn = (text: string) => (/^\d{1,5}$/.test(text.trim()) ? Number(text) : null);
    const setMinimum = (text: string) => {
        const count = text.trim() ? numberIn(text) : 0;
        if (count !== null) onChange({ ...demand, minimum: count, maximum: maximum === null ? null : Math.max(count, maximum) });
    };
    const setMaximum = (text: string) => {
        const count = numberIn(text);
        if (count !== null) onChange({ ...demand, minimum: Math.min(minimum, count), maximum: count });
        else if (!text.trim()) onChange({ ...demand, maximum: null });
    };
    return (
        <>
            <Choices
                name={m.rows}
                look="vertical"
                of={USUAL.map(([least, most]) => ({
                    text: checks.selection(least, most),
                    isChosen: least === minimum && most === maximum,
                    choose: () => onChange({ ...demand, minimum: least, maximum: most }),
                }))}
            />
            <div className="editor pair">
                <TextField name={m.minimum} value={String(minimum)} onChange={setMinimum} />
                <TextField name={m.maximum} value={maximum === null ? "" : String(maximum)} placeholder={m.noMaximum} onChange={setMaximum} />
            </div>
        </>
    );
}

/** What the user can choose from in the environment. */
export interface Sources {
    location: BarLocation;
    columns: Columns;
    scripts: Scripts;
}

function DemandField({ demand, sources, onChange }: { demand: Demand; sources: Sources; onChange: (demand: Demand) => void }) {
    const { checks, conditionEditor: m } = useMessages();
    switch (demand.kind) {
        case "formState":
            return (
                <Choices
                    name={checks.formState}
                    look="vertical"
                    of={Object.values(FORM_STATE_DEMANDS).map((each) => ({
                        text: checkText(each, checks),
                        isChosen: each.state === demand.state && each.inverted === demand.inverted,
                        choose: () => onChange(each),
                    }))}
                />
            );
        case "selection":
            return <SelectionField demand={demand} onChange={onChange} />;
        case "value":
            return <ValueField demand={demand} columns={sources.columns} onChange={onChange} />;
        case "javascript":
            return <ScriptField demand={demand} location={sources.location} scripts={sources.scripts} onChange={onChange} />;
        case "privilege":
            return (
                <Choices
                    name={m.mayDo}
                    look="wide"
                    of={PRIVILEGES.map((privilege) => ({
                        text: checks.privileges[privilege] ?? privilege,
                        isChosen: privilege === demand.privilege,
                        choose: () => onChange({ ...demand, privilege }),
                    }))}
                />
            );
    }
}

interface Props {
    demand: Demand;
    sources: Sources;
    /** How many other buttons have the condition, when a change can go to all of them. */
    others: number;
    onChange: (demand: Demand, change: Pick<ConditionChange, "forAll">) => void;
}

export function ConditionEditor({ demand, sources, others, onChange }: Props) {
    const { conditionEditor: m } = useMessages();
    const [forAll, setForAll] = useState(false);
    return (
        <>
            {others > 0 && (
                <Choices
                    name={m.goesFor}
                    look="wide"
                    keepsFocus
                    of={[
                        { text: m.onlyThis, isChosen: !forAll, choose: () => setForAll(false) },
                        { text: m.all(others + 1), isChosen: forAll, choose: () => setForAll(true) },
                    ]}
                />
            )}
            <DemandField demand={demand} sources={sources} onChange={(next) => onChange(next, { forAll })} />
        </>
    );
}
