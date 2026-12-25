interface Choice {
    text: string;
    isChosen: boolean;
    choose: () => void;
}

interface Props {
    name: string;
    of: Choice[];
    look?: string;
    /** A click leaves the keyboard where it is, so that a text the user is typing is not taken over yet. */
    keepsFocus?: boolean;
}

/** One of a few answers, all of them in sight. */
export const Choices = ({ name, of, look = "", keepsFocus = false }: Props) => (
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
