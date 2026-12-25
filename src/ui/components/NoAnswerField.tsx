/** What counts while a condition has no answer. Everybody reads it, experts can change it. */
import { useFeature } from "../features";
import { useMessages } from "../i18n";
import { Choices } from "./Choices";

interface Props {
    /** What gives the answer. "opposite" is a function that must say no. */
    of: "value" | "javascript" | "opposite";
    isMet: boolean;
    /** Null while there is no condition yet. */
    onChange: ((isMet: boolean) => void) | null;
}

export function NoAnswerField({ of, isMet, onChange }: Props) {
    const { conditionEditor } = useMessages();
    const isOffered = useFeature("noAnswer");
    const m = conditionEditor.noAnswer[of];
    return (
        <>
            {isOffered && onChange && (
                <Choices
                    name={m.title}
                    look="vertical"
                    of={[false, true].map((answer) => ({
                        text: answer ? conditionEditor.met : conditionEditor.notMet,
                        isChosen: answer === isMet,
                        choose: () => onChange(answer),
                    }))}
                />
            )}
            <p className="hint">{isMet ? m.met : m.notMet}</p>
        </>
    );
}
