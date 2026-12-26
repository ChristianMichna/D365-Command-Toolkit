/** Two states of a ribbon line by line, both written the same way, so only real changes stand out. */
import { elementsOf, writeXml, type XmlElement, type XmlNode } from "../xml/xml";
import { ofRibbon } from "./modernParts";
import type { OwnRibbon } from "./ownRibbon";
import type { RibbonChange } from "./ribbonChanges";
import { CONTAINERS, ribbonXml } from "./solutionFile";

export interface DiffLine {
    /** The line in the whole ribbon. */
    number: number;
    text: string;
}
export interface DiffRow {
    /** Null for a line that is new. */
    before: DiffLine | null;
    /** Null for a line that is gone. */
    after: DiffLine | null;
    isChanged: boolean;
}

/** One element per line, indented by its depth. Blank text between elements means nothing and is left out. */
function linesOf(node: XmlNode, indent = ""): string[] {
    if (node.kind !== "element") {
        const lines = writeXml(node).split("\n");
        return lines.filter((line) => line.trim()).map((line) => indent + line.trim());
    }
    const inside = node.children.flatMap((child) => linesOf(child, `${indent}  `));
    const empty = writeXml({ ...node, children: [] });
    return inside.length ? [indent + empty.replace(/ \/>$/, ">"), ...inside, `${indent}</${node.name}>`] : [indent + empty];
}

/** The whole ribbon as text, written the same way as in a diff. */
export const ribbonText = (ribbon: OwnRibbon) => `${linesOf(ribbonXml(ribbon)).join("\n")}\n`;

const keyOf = (kind: string, id: string) => `${kind}|${id}`;

/** Where each part begins in the whole ribbon. */
function firstLines(ribbon: OwnRibbon): Map<string, number> {
    // The parts stand in the file in the same order as in the ribbon, kind by kind.
    const waiting = new Map<string, string[]>();
    for (const { id, xml } of ofRibbon(ribbon).parts) waiting.set(xml.name, [...(waiting.get(xml.name) ?? []), id]);
    const starts = new Map<string, number>();
    let next = 1;
    const walk = (element: XmlElement) => {
        const children = elementsOf(element);
        if (!CONTAINERS.has(element.name)) {
            starts.set(keyOf(element.name, waiting.get(element.name)?.shift() ?? ""), next);
            next += linesOf(element).length;
            return;
        }
        next++;
        children.forEach(walk);
        if (children.length) next++;
    };
    walk(ribbonXml(ribbon));
    return starts;
}

/** The lines both have in common, as pairs of indexes: a longest common subsequence. */
function commonLines(before: string[], after: string[]): Array<[number, number]> {
    const lengths = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
    const lengthAt = (row: number, column: number) => lengths[row]?.[column] ?? 0;
    for (let row = before.length - 1; row >= 0; row--)
        for (let column = after.length - 1; column >= 0; column--) {
            const longest = before[row] === after[column] ? lengthAt(row + 1, column + 1) + 1 : Math.max(lengthAt(row + 1, column), lengthAt(row, column + 1));
            lengths[row]?.fill(longest, column, column + 1);
        }
    const pairs: Array<[number, number]> = [];
    for (let row = 0, column = 0; row < before.length && column < after.length;)
        if (before[row] === after[column]) pairs.push([row++, column++]);
        else if (lengthAt(row + 1, column) >= lengthAt(row, column + 1)) row++;
        else column++;
    return pairs;
}

function rowsOf(before: DiffLine[], after: DiffLine[]): DiffRow[] {
    const pairs = commonLines(
        before.map(({ text }) => text),
        after.map(({ text }) => text),
    );
    const rows: DiffRow[] = [];
    let [row, column] = [0, 0];
    // A changed line stands beside the one that took its place.
    for (const [nextRow, nextColumn] of [...pairs, [before.length, after.length] as const]) {
        const height = Math.max(nextRow - row, nextColumn - column);
        for (let index = 0; index < height; index++)
            rows.push({
                before: row + index < nextRow ? (before[row + index] ?? null) : null,
                after: column + index < nextColumn ? (after[column + index] ?? null) : null,
                isChanged: true,
            });
        const [left, right] = [before[nextRow], after[nextColumn]];
        if (left && right) rows.push({ before: left, after: right, isChanged: false });
        [row, column] = [nextRow + 1, nextColumn + 1];
    }
    return rows;
}

/** Gives the lines of each part that differs between two states. */
export function ribbonDiff(before: OwnRibbon, after: OwnRibbon): (change: RibbonChange) => DiffRow[] {
    const [starts, currentStarts] = [firstLines(before), firstLines(after)];
    return ({ part, before: old, after: current }) => {
        const numbered = (xml: XmlElement | null, first = 1) => (xml ? linesOf(xml).map((text, index) => ({ number: first + index, text })) : []);
        const key = keyOf(part.kind, part.id);
        return rowsOf(numbered(old, starts.get(key)), numbered(current, currentStarts.get(key)));
    };
}
