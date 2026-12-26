/** Lets the user choose what a function gets: values the app fills in, and values that are always the same. */
import { useState } from "react";
import type { BarLocation } from "../../core/ribbon/location";
import { filledIn, type FilledIn, type Fixed, type Parameter } from "../../core/ribbon/parameters";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { parameterName } from "../ribbonText";
import { Icon } from "./Icon";
import { PickList } from "./PickList";
import { RowButton } from "./RowButton";
import { TextField } from "./TextField";

const OF_LIST: FilledIn[] = [
    "SelectedControlSelectedItemIds",
    "SelectedControl",
    "SelectedControlSelectedItemReferences",
    "SelectedControlSelectedItemCount",
    "FirstSelectedItemId",
    "SelectedControlAllItemIds",
    "SelectedControlAllItemReferences",
    "SelectedControlAllItemCount",
    "SelectedControlUnselectedItemIds",
    "SelectedControlUnselectedItemReferences",
    "SelectedControlUnselectedItemCount",
    "SelectedEntityTypeName",
];
const OF_PAGE: FilledIn[] = ["FirstPrimaryItemId", "PrimaryEntityTypeName"];
const OF_FORM: FilledIn[] = ["PrimaryControl", ...OF_PAGE];
const EVERYWHERE: FilledIn[] = ["CommandProperties", "UserLcid", "OrgLcid", "OrgName"];
/** What makes sense at each place. */
const OFFERS: Record<BarLocation, FilledIn[]> = {
    form: [...OF_FORM, ...EVERYWHERE],
    view: [...OF_LIST, ...EVERYWHERE],
    subgrid: [...OF_LIST, ...OF_FORM, ...EVERYWHERE],
    top: [...OF_PAGE, ...EVERYWHERE],
};
/** Values of the user's own begin with these. */
const OWN: Array<{ element: Fixed; value: string }> = [
    { element: "StringParameter", value: "" },
    { element: "IntParameter", value: "0" },
    { element: "BoolParameter", value: "true" },
];

/** A number the way the ribbon writes it. Null for anything else, for more digits than arrive, and for "1.000", which may be one or a thousand. */
function numberOf(text: string): Parameter | null {
    const plain = text.trim().replace(",", ".");
    if (!/^-?\d{1,9}(\.\d{1,6})?$/.test(plain) || /^-?[1-9]\d{0,2}\.\d{3}$/.test(plain)) return null;
    const value = Number(plain);
    return { element: Number.isInteger(value) ? "IntParameter" : "DecimalParameter", value: String(value) };
}

interface ValueProps {
    parameter: Parameter;
    name: string;
    isFresh: boolean;
    onChange: (parameter: Parameter) => void;
}

function Value({ parameter: { element, value }, name, isFresh, onChange }: ValueProps) {
    const { parameters: m } = useMessages();
    if (element === "StringParameter") return <TextField name={name} value={value} isFresh={isFresh} onChange={(text) => onChange({ element, value: text })} />;
    if (element === "IntParameter" || element === "DecimalParameter") {
        const take = (text: string) => {
            const number = numberOf(text);
            if (number) onChange(number);
        };
        return <TextField name={name} value={value} isFresh={isFresh} onChange={take} />;
    }
    if (element !== "BoolParameter") return <span>{name}</span>;
    return (
        <div className="segments" role="group" aria-label={name}>
            {value !== "true" && value !== "false" && (
                <button type="button" aria-pressed="true">
                    {value}
                </button>
            )}
            {(["true", "false"] as const).map((each) => (
                <button key={each} type="button" aria-pressed={value === each} onClick={() => onChange({ element, value: each })}>
                    {m.yesNo[each]}
                </button>
            ))}
        </div>
    );
}

interface Props {
    location: BarLocation;
    parameters: Parameter[];
    /** What stands there instead when the tool cannot read it. */
    unread: string | undefined;
    onChange: (parameters: Parameter[]) => void;
}

export function ParametersField({ location, parameters, unread, onChange }: Props) {
    const { parameters: m } = useMessages();
    const [isAdding, setIsAdding] = useState(false);
    /** The one the user has just added and will want to fill in, until the focus is there. */
    const [fresh, setFresh] = useState<number | null>(null);
    const without = (index: number) => parameters.filter((_, at) => at !== index);
    const earlier = (index: number, parameter: Parameter) => {
        const rest = without(index);
        return [...rest.slice(0, index - 1), parameter, ...rest.slice(index - 1)];
    };
    return (
        <section className="editor" aria-label={m.title}>
            <span className="label">{m.title}</span>
            {unread !== undefined ? (
                <p className="notice">
                    {m.unread} <span className="technical">{unread}</span>
                </p>
            ) : (
                !parameters.length && <p className="hint">{m.nothing}</p>
            )}
            <ol className="parameters" onFocus={() => setFresh(null)}>
                {parameters.map((parameter, index) => {
                    const name = parameterName(parameter, location, m);
                    return (
                        <li key={`${index} ${name}`} title={parameter.element === "CrmParameter" ? parameter.value : undefined}>
                            <Value
                                parameter={parameter}
                                name={name}
                                isFresh={fresh === index}
                                onChange={(next) => onChange(parameters.map((each, at) => (at === index ? next : each)))}
                            />
                            {index > 0 && <RowButton icon="up" text={m.earlier(index + 1, name)} onClick={() => onChange(earlier(index, parameter))} />}
                            <RowButton icon="close" text={m.remove(index + 1, name)} onClick={() => onChange(without(index))} />
                        </li>
                    );
                })}
            </ol>
            <button type="button" className="button" aria-expanded={isAdding} onClick={() => setIsAdding(!isAdding)}>
                <Icon name={isAdding ? "up" : "plus"} />
                {m.add}
            </button>
            {isAdding && (
                <PickList
                    title={m.which}
                    search={m.find}
                    entries={[...OWN, ...OFFERS[location].map(filledIn)].map((parameter) => ({
                        key: `${parameter.element} ${parameter.value}`,
                        name: parameterName(parameter, location, m),
                        technicalName: parameter.element === "CrmParameter" ? parameter.value : m.ownHint,
                        selected: false,
                        pick: (event) => {
                            focusAround(event);
                            setIsAdding(false);
                            if (parameter.element === "StringParameter" || parameter.element === "IntParameter") setFresh(parameters.length);
                            onChange([...parameters, parameter]);
                        },
                    }))}
                >
                    {null}
                </PickList>
            )}
        </section>
    );
}
