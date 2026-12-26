/** The texts of a button, in one language at a time. */
import type { Loadable } from "../../app/ribbonStore";
import { followersOf, isReference, textIn, type ButtonText, type TextAttribute, type TextField as Field } from "../../core/ribbon/editing";
import { useFeature } from "../features";
import { useMessages } from "../i18n";
import { languageName } from "../languageName";
import { Choices } from "./Choices";
import { FeatureHint } from "./FeatureHint";
import { LoadState } from "./LoadState";
import { TextField } from "./TextField";

export const TEXT_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription"] as const satisfies TextAttribute[];

/** The languages the user can choose from, and the one they work in. */
interface Languages {
    /** Those of the environment. */
    installed: Loadable<string[]>;
    load: () => void;
    /** Null until the user chooses. */
    chosen: string | null;
    onChoose: (language: string) => void;
}

export interface TextsProps {
    texts: Array<{ attribute: TextAttribute; values: ButtonText[] }>;
    languages: Languages;
    /** Dataverse then only takes the texts in the language of the user. */
    isModern: boolean;
    /** The user has just added the button. */
    isFresh: boolean;
    onText: (field: Field, value: string, isTyping: boolean, languages: string[]) => void;
}

export function TextsField({ texts, languages: { installed, load, chosen, onChoose }, isModern, isFresh, onText }: TextsProps) {
    const { details: m, locale } = useMessages();
    const canTranslate = useFeature("languages") && !isModern;
    const ofEnvironment = installed.status === "ready" ? installed.value : [];
    const used = texts.flatMap(({ values }) => values.flatMap(({ language }) => language ?? []));
    const all = [...new Set([...(canTranslate ? ofEnvironment : []), ...used])];
    const language = all.find((each) => each === chosen) ?? all[0] ?? null;
    // The language of a field must not change under the hands of somebody who types.
    if (canTranslate && (installed.status === "idle" || installed.status === "loading")) return <LoadState of={installed} onRetry={load} />;

    const nameOf = (code: string) => languageName(code, locale);
    /** Nobody may lose a text, so it can only begin to differ once all languages are known. */
    const offered = canTranslate && ofEnvironment.length ? all : [];
    // A text for everybody is taken for one in the language the environment was made in.
    const others = ofEnvironment.filter((each) => !(used.length ? used : ofEnvironment.slice(0, 1)).includes(each));
    return (
        <>
            {canTranslate && <LoadState of={installed} what={m.language} onRetry={load} />}
            {all.length > 1 && (
                <Choices
                    name={m.language}
                    look="wide"
                    of={all.map((each) => ({ text: nameOf(each), isChosen: each === language, choose: () => onChoose(each) }))}
                />
            )}
            {all.length > 1 && <p className="hint">{m.languageHint}</p>}
            {texts.map(({ attribute, values }) => {
                const isPlain = values.some((each) => each.language === null);
                const field = { attribute, language };
                const text = textIn(values, language);
                const isFollowed =
                    attribute === "LabelText" &&
                    texts.some((other) => other.attribute !== attribute && followersOf(values, other.values, language, offered).length);
                return (
                    <div key={attribute} className="editor">
                        <TextField
                            name={m.texts[attribute]}
                            value={text}
                            isFresh={isFresh && attribute === "LabelText"}
                            onType={(value) => onText(field, value, true, offered)}
                            onChange={(value) => onText(field, value, false, offered)}
                        />
                        {isFollowed && <p className="hint">{m.sameTooltip}</p>}
                        {isPlain && text && all.length > 1 && (
                            <p className="hint">{offered.length && !isReference(text) ? m.everyLanguage : m.alwaysEveryLanguage}</p>
                        )}
                        {!text && !isPlain && language !== null && <p className="notice">{m.noText(nameOf(language))}</p>}
                    </div>
                );
            })}
            {canTranslate && ofEnvironment.length === 1 && <p className="hint">{m.oneLanguage}</p>}
            {isModern && ofEnvironment.length > 1 && <p className="hint">{m.onlyOwnLanguage}</p>}
            {!canTranslate && !isModern && others.length > 0 && <FeatureHint feature="languages" text={m.moreLanguages(others.map(nameOf).join(", "))} />}
        </>
    );
}
