import { FORM_STATE_DEMANDS, isAboutNew, type SingleDemand } from "../../core/ribbon/conditionEditing";
import { useMessages } from "../i18n";
import { checkText } from "../ribbonText";
import { Choices } from "./Choices";

type FormStateDemand = Extract<SingleDemand, { kind: "formState" }>;

/** @param demand Null for a new condition, which begins with a click on one of the states. */
export function FormStateField({ demand, onChange }: { demand: FormStateDemand | null; onChange: (demand: FormStateDemand) => void }) {
    const { checks } = useMessages();
    return (
        <Choices
            name={checks.formState}
            look="vertical"
            of={Object.values(FORM_STATE_DEMANDS).map((each) => ({
                text: checkText(each, checks),
                isChosen: demand !== null && each.state === demand.state && (each.inverted === demand.inverted || !isAboutNew(demand)),
                choose: () => onChange(demand === null || isAboutNew(each) || isAboutNew(demand) ? each : { ...each, inverted: demand.inverted }),
            }))}
        />
    );
}
