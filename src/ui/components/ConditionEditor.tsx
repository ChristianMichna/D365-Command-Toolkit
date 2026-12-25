/** What a condition asks for, the way the user can change it. */
import { Fragment, useState } from "react";
import {
    alternativesIn,
    demandFor,
    FORM_STATE_DEMANDS,
    typeFor,
    type ConditionChange,
    type Demand,
    type SingleDemand,
} from "../../core/ribbon/conditionEditing";
import { PRIVILEGES } from "../../core/ribbon/conditions";
import { useFeature } from "../features";
import { useMessages } from "../i18n";
import { checkText } from "../ribbonText";
import { Choices } from "./Choices";
import { FeatureHint } from "./FeatureHint";
import { Icon } from "./Icon";
import { KINDS, NewDemand, type Sources } from "./NewDemand";
import { RowButton } from "./RowButton";
import { ScriptField } from "./ScriptField";
import { TextField } from "./TextField";
import { ValueField } from "./ValueField";

/** "New" and "saved" are the opposite of each other. */
const isAboutNew = (demand: SingleDemand) => demand.kind === "formState" && demand.state === FORM_STATE_DEMANDS.new.state;

type SelectionDemand = Extract<SingleDemand, { kind: "selection" }>;
/** The numbers of rows most buttons ask for. Null for no limit. */
const USUAL: Array<[minimum: number, maximum: number | null]> = [
    [1, 1],
    [1, null],
    [0, 0],
    [0, null],
];

function SelectionField({ demand, onChange }: { demand: SelectionDemand; onChange: (demand: SingleDemand) => void }) {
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

function DemandField({ demand, sources, onChange }: { demand: SingleDemand; sources: Sources; onChange: (demand: SingleDemand) => void }) {
    const { checks, conditionEditor: m } = useMessages();
    switch (demand.kind) {
        case "formState":
            return (
                <Choices
                    name={checks.formState}
                    look="vertical"
                    of={Object.values(FORM_STATE_DEMANDS).map((each) => ({
                        text: checkText(each, checks),
                        isChosen: each.state === demand.state && (each.inverted === demand.inverted || !isAboutNew(demand)),
                        choose: () => onChange(isAboutNew(each) || isAboutNew(demand) ? each : { ...each, inverted: demand.inverted }),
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

/** Lets the user ask for the opposite. */
function OppositeField({ demand, onChange }: { demand: SingleDemand; onChange: (demand: SingleDemand) => void }) {
    const { conditionEditor: m } = useMessages();
    if (isAboutNew(demand)) return null;
    const choose = (inverted: boolean) => () =>
        // A missing value is another value too, while a function without an answer says neither yes nor no.
        onChange(demand.kind === "value" ? { ...demand, inverted, orUnknown: !demand.orUnknown } : { ...demand, inverted });
    return (
        <Choices
            name={m.opposite}
            look="vertical"
            of={[
                { text: m.mustHold, isChosen: !demand.inverted, choose: choose(false) },
                { text: m.mustNotHold, isChosen: demand.inverted, choose: choose(true) },
            ]}
        />
    );
}

/** Whether it takes the settings for experts to change it. "Saved" is the opposite of new, but nobody has to know that. */
export const isCombined = (demand: Demand) => demand.kind === "anyOf" || (demand.inverted && !isAboutNew(demand));

interface AlternativesProps {
    of: SingleDemand[];
    /** The one the user looks at. */
    chosen: number | null;
    onChoose: (index: number) => void;
    onRemove: (index: number) => void;
}

function Alternatives({ of, chosen, onChoose, onRemove }: AlternativesProps) {
    const { conditionEditor: m, checks } = useMessages();
    return (
        <section className="editor" aria-label={checks.anyOf}>
            <span className="label">{checks.anyOf}</span>
            <ol className="parameters">
                {of.map((each, index) => {
                    const check = checkText(each, checks);
                    const text = each.kind === "privilege" ? `${check} (${checks.privilegeKind(each.table)})` : check;
                    return (
                        <li key={index}>
                            <button type="button" className="row" aria-pressed={index === chosen} onClick={() => onChoose(index)}>
                                <span className="row-text wrap">{text}</span>
                            </button>
                            <RowButton icon="close" text={m.removeAlternative(text)} onClick={() => onRemove(index)} />
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}

interface OrElseProps {
    /** What is enough already. */
    alternatives: SingleDemand[];
    sources: Sources;
    isOpen: boolean;
    onToggle: () => void;
    onNew: (demand: SingleDemand) => void;
}

function OrElse({ alternatives, sources, isOpen, onToggle, onNew }: OrElseProps) {
    const { conditionEditor: m } = useMessages();
    const kinds = KINDS[sources.location];
    const fitting = kinds.filter((kind) => typeFor([...alternatives.map((each) => each.kind), kind]));
    return (
        <section className="editor" aria-label={m.orElse}>
            <button type="button" className="button" aria-expanded={isOpen} onClick={onToggle}>
                <Icon name={isOpen ? "up" : "plus"} />
                {m.orElse}
            </button>
            {isOpen && (
                <>
                    <p className="hint">{fitting.length < kinds.length ? m.orElseHintSome : m.orElseHint}</p>
                    <NewDemand kinds={fitting} sources={sources} onNew={onNew} />
                </>
            )}
        </section>
    );
}

interface Props {
    demand: Demand;
    sources: Sources;
    /** How many other buttons have the condition, when a change can go to all of them. */
    others: number;
    onChange: (demand: Demand, change: Omit<ConditionChange, "name">) => void;
}

export function ConditionEditor({ demand, sources, others, onChange }: Props) {
    const { conditionEditor: m } = useMessages();
    const canCombine = useFeature("combining");
    const [forAll, setForAll] = useState(false);
    const alternatives = alternativesIn(demand);
    /** The one the user looks at. The newest stands last. */
    const [chosen, setChosen] = useState(alternatives.length - 1);
    const [isAdding, setIsAdding] = useState(false);
    // An undo may have taken it away.
    const index = Math.min(chosen, alternatives.length - 1);
    const current = alternatives[index];

    const look = (at: number) => {
        setIsAdding(false);
        setChosen(at);
    };
    const change = (next: SingleDemand[], without?: number) => onChange(demandFor(next), { forAll, without });
    const changeCurrent = (next: SingleDemand) => change(alternatives.map((each, at) => (at === index ? next : each)));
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
            {alternatives.length > 1 && (
                <Alternatives
                    of={alternatives}
                    chosen={isAdding ? null : index}
                    onChoose={look}
                    onRemove={(gone) => {
                        if (gone < index) setChosen(index - 1);
                        change(
                            alternatives.filter((_, at) => at !== gone),
                            gone,
                        );
                    }}
                />
            )}
            {current && !isAdding && (
                <Fragment key={`${index} of ${alternatives.length}`}>
                    <DemandField demand={current} sources={sources} onChange={changeCurrent} />
                    {canCombine && <OppositeField demand={current} onChange={changeCurrent} />}
                </Fragment>
            )}
            {canCombine ? (
                <OrElse
                    alternatives={alternatives}
                    sources={sources}
                    isOpen={isAdding}
                    onToggle={() => setIsAdding(!isAdding)}
                    onNew={(next) => {
                        look(alternatives.length);
                        change([...alternatives, next]);
                    }}
                />
            ) : (
                <FeatureHint feature="combining" text={m.combineHint} />
            )}
        </>
    );
}
