/** Why a field did not take a text over. Screen readers say it at once. */
export const Problem = ({ id, text }: { id: string; text: string | null }) => (
    <span id={id} role="alert" className={text === null ? undefined : "notice"}>
        {text}
    </span>
);
