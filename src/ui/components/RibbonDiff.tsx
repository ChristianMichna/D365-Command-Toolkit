/** Two states of a ribbon beside or below each other, with the changes under the name of the button they belong to. */
import { useMemo, useState } from "react";
import { groupChanges } from "../../core/ribbon/changeGroups";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import type { RibbonChange } from "../../core/ribbon/ribbonChanges";
import { ribbonDiff, type DiffLine, type DiffRow } from "../../core/ribbon/ribbonDiff";
import { groupText } from "../changeText";
import { useMessages } from "../i18n";

interface Props {
    before: OwnRibbon;
    after: OwnRibbon;
    /** What the two states are called. */
    names: { before: string; after: string };
    /** Gives each group an id to jump to. */
    idOf?: (index: number) => string;
}

const TOKENS = /(?<comment><!--.*)|(?<tag><\/?[^\s<>/]+|\/?>)|(?<attribute>[^\s<>"=]+(?==))|(?<value>"[^"]*")|[^<"\s]+|\s+|./gu;

/** The piece of a line that is not the same in another one, widened to whole words. */
function changedPiece(text: string, other: string): [from: number, to: number] {
    const wordsOf = (line: string): string[] => line.match(/[\p{L}\p{N}]+|./gu) ?? [];
    const [words, others] = [wordsOf(text), wordsOf(other)];
    const shorter = Math.min(words.length, others.length);
    let start = 0;
    while (start < shorter && words[start] === others[start]) start++;
    let end = 0;
    while (end < shorter - start && words.at(-1 - end) === others.at(-1 - end)) end++;
    return [words.slice(0, start).join("").length, text.length - words.slice(words.length - end).join("").length];
}

function Code({ text, other }: { text: string; other: string | null }) {
    const [from, to] = other === null ? [0, 0] : changedPiece(text, other);
    return (
        <code>
            {[...text.matchAll(TOKENS)].flatMap(({ 0: token, index, groups = {} }) => {
                const kind = Object.keys(groups).find((name) => groups[name] !== undefined) ?? "";
                const cuts = [index, ...[from, to].filter((cut) => cut > index && cut < index + token.length), index + token.length];
                return cuts.slice(1).map((end, piece) => {
                    const start = cuts[piece] ?? end;
                    const isMarked = start >= from && end <= to;
                    return (
                        <span key={start} className={`${kind}${isMarked ? " marked" : ""}`}>
                            {text.slice(start, end)}
                        </span>
                    );
                });
            })}
        </code>
    );
}

interface SideProps {
    line: DiffLine | null;
    /** The line that stands for this one in the other state. */
    other: DiffLine | null;
    /** Null for a line that has not changed. */
    sign: "+" | "−" | null;
}

function Side({ line, other, sign }: SideProps) {
    const change = sign === "+" ? " added" : sign ? " removed" : "";
    if (!line)
        return (
            <>
                <td className="number nothing" />
                <td className="nothing" />
            </>
        );
    return (
        <>
            <td className={`number${change}`}>
                {line.number}
                <span className="sign">{sign}</span>
            </td>
            <td className={change.trim() || undefined}>
                <Code text={line.text} other={sign && other ? other.text : null} />
            </td>
        </>
    );
}

/** Below each other, the old lines of a change stand above the new ones. */
function inlineSides(rows: DiffRow[]): SideProps[] {
    const sides: SideProps[] = [];
    let added: SideProps[] = [];
    for (const { before, after, isChanged } of [...rows, { before: null, after: null, isChanged: false }]) {
        if (isChanged) {
            if (before) sides.push({ line: before, other: after, sign: "−" });
            if (after) added.push({ line: after, other: before, sign: "+" });
        } else {
            sides.push(...added);
            added = [];
            if (after) sides.push({ line: after, other: null, sign: null });
        }
    }
    return sides;
}

/** What a button is comes first, then what it does, then what it says. */
const KINDS = ["CustomAction", "HideCustomAction", "GroupTemplate", "CommandDefinition", "TabDisplayRule", "DisplayRule", "EnableRule", "LocLabel"];
const byKind = (a: RibbonChange, b: RibbonChange) => KINDS.indexOf(a.part.kind) - KINDS.indexOf(b.part.kind);

export function RibbonDiff({ before, after, names, idOf }: Props) {
    const m = useMessages();
    const [isInline, setIsInline] = useState(false);
    const groups = useMemo(() => {
        const rowsOf = ribbonDiff(before, after);
        return groupChanges(before, after).map((group) => ({
            group,
            parts: [...group.changes].sort(byKind).map((change) => ({ change, rows: rowsOf(change) })),
        }));
    }, [before, after]);
    const changed = groups.flatMap(({ parts }) => parts.flatMap(({ rows }) => rows.filter((row) => row.isChanged)));

    return (
        <div className="diff">
            <div className="diff-head">
                <span className="technical">RibbonDiffXml</span>
                <span className="pill visible">+{changed.filter((row) => row.after).length}</span>
                <span className="pill bad">−{changed.filter((row) => row.before).length}</span>
                <span className="space" />
                <div className="segments" role="group" aria-label={m.changes.view}>
                    {[false, true].map((inline) => (
                        <button key={String(inline)} type="button" aria-pressed={inline === isInline} onClick={() => setIsInline(inline)}>
                            {inline ? m.changes.inline : m.changes.sideBySide}
                        </button>
                    ))}
                </div>
            </div>
            <div className={`diff-names label${isInline ? " inline" : ""}`}>
                <span>{isInline ? `− ${names.before}` : names.before}</span>
                <span>{isInline ? `+ ${names.after}` : names.after}</span>
            </div>
            <div className="diff-body">
                {groups.map(({ group, parts }, index) => {
                    const { title } = groupText(group, m);
                    return (
                        <section key={index} id={idOf?.(index)} tabIndex={-1} aria-label={title}>
                            <h2>{title}</h2>
                            {parts.map(({ change: { part }, rows }) => (
                                <table key={`${part.kind}|${part.id}`} className={isInline ? "inline" : undefined} aria-label={`${part.kind} ${part.id}`}>
                                    <tbody>
                                        {isInline
                                            ? inlineSides(rows).map((side, line) => (
                                                  <tr key={line}>
                                                      <Side {...side} />
                                                  </tr>
                                              ))
                                            : rows.map((row, line) => (
                                                  <tr key={line}>
                                                      <Side line={row.before} other={row.after} sign={row.isChanged ? "−" : null} />
                                                      <Side line={row.after} other={row.before} sign={row.isChanged ? "+" : null} />
                                                  </tr>
                                              ))}
                                    </tbody>
                                </table>
                            ))}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
