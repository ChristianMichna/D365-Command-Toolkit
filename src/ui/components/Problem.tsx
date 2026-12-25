/** Why a field did not take a text over. Screen readers say it at once. */
export const Problem = ({ text }: { text: string | null }) => (
    <span role="alert" className={text === null ? undefined : "notice"}>
        {text}
    </span>
);
