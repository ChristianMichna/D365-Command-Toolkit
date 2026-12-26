/** The texts of a button, in one language at a time. */
import type { Loadable } from "../../app/ribbonStore";
import type { Languages } from "../../core/languages";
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
interface LanguageChoice {
    known: Loadable<Languages>;
    load: () => void;
    /** Null until the user chooses. */
    chosen: string | null;
    onChoose: (language: string) => void;
}

export interface TextsProps {
    texts: Array<{ attribute: TextAttribute; values: ButtonText[] }>;
    /** What references to texts of Microsoft say. */
    readable: Record<string, string>;
    languages: LanguageChoice;
    /** Whoever has no text in their language then reads the one of the first language. A button of the ribbon shows them no text at all. */
    isModern: boolean;
    /** Nobody has published the button yet. */
    isNew: boolean;
    /** The user has just added the button. */
    isFresh: boolean;
    onText: (field: Field, value: string, isTyping: boolean, languages: string[]) => void;
}

export function TextsField({ texts, readable, languages: { known, load, chosen, onChoose }, isModern, isNew, isFresh, onText }: TextsProps) {
    const { details: m, locale } = useMessages();
    const canTranslate = useFeature("languages");
    const { installed: ofEnvironment, own } = known.status === "ready" ? known.value : { installed: [], own: null };
    const used = texts.flatMap(({ values }) => values.flatMap(({ language }) => language ?? []));
    const all = [...new Set([...(canTranslate ? ofEnvironment : []), ...used])];
    // Without asking for languages, a user only writes in their own one. In the first one they write for everybody who has no other text, and
    // a button that is not published yet has no text somebody could lose.
    const isOnlyForOwn = isModern && !isNew && !canTranslate && own !== null && ofEnvironment.indexOf(own) > 0;
    const language = all.find((each) => each === chosen) ?? (isOnlyForOwn ? own : all.find((each) => each === own)) ?? all[0] ?? null;
    // The language of a field must not change under the hands of somebody who types. A modern button would show the change to everybody.
    const isWaiting = known.status === "idle" || known.status === "loading";
    if (isWaiting ? canTranslate || isModern || all.length > 1 : isModern && known.status === "failed")
        return <LoadState of={known} what={m.language} onRetry={load} />;

    const nameOf = (code: string) => languageName(code, locale);
    /** Nobody may lose a text, so it can only begin to differ once all languages are known. */
    const offered = canTranslate && ofEnvironment.length ? all : isOnlyForOwn ? ofEnvironment : [];
    // A text for everybody is taken for one in the language the environment was made in.
    const others = ofEnvironment.filter((each) => !(used.length ? used : isOnlyForOwn ? [own] : ofEnvironment.slice(0, 1)).includes(each));
    return (
        <>
            {canTranslate && <LoadState of={known} what={m.language} onRetry={load} />}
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
                const shown = readable[text] ?? text;
                // Who brings the old text back keeps the one of Microsoft, in every language.
                const change = (isTyping: boolean) => (value: string) => onText(field, value === shown ? text : value, isTyping, offered);
                const isFollowed =
                    attribute === "LabelText" &&
                    texts.some((other) => other.attribute !== attribute && followersOf(values, other.values, language, offered).length);
                return (
                    <div key={attribute} className="editor">
                        <TextField
                            name={m.texts[attribute]}
                            value={shown}
                            isFresh={isFresh && attribute === "LabelText"}
                            onType={change(true)}
                            onChange={change(false)}
                        />
                        {isFollowed && <p className="hint">{m.sameTooltip}</p>}
                        {isPlain && text && (all.length > 1 || (isModern && ofEnvironment.length > 1 && !isOnlyForOwn)) && (
                            <p className="hint">{offered.length && !isReference(text) ? m.everyLanguage : m.alwaysEveryLanguage}</p>
                        )}
                        {!text && !isPlain && language !== null && <p className="notice">{m.noText(nameOf(language))}</p>}
                    </div>
                );
            })}
            {isOnlyForOwn && all.length < 2 && <p className="hint">{m.onlyOwnLanguage}</p>}
            {canTranslate && ofEnvironment.length === 1 && <p className="hint">{m.oneLanguage}</p>}
            {!canTranslate && others.length > 0 && <FeatureHint feature="languages" text={m.moreLanguages(others.map(nameOf).join(", "))} />}
        </>
    );
}
