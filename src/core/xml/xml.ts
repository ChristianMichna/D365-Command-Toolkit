/**
 * XML as a plain tree that keeps everything a ribbon part holds, known to the tool or not: the names, the order, the
 * attributes, the texts and the comments. Reading is strict, so a part that is not well-formed never enters the tool.
 */
import { SaxesParser } from "saxes";

export interface XmlElement {
    kind: "element";
    name: string;
    attributes: Record<string, string>;
    children: XmlNode[];
}
export type XmlNode = XmlElement | { kind: "text"; text: string } | { kind: "comment"; text: string };

export const element = (name: string, attributes: Record<string, string>, children: XmlNode[] = []): XmlElement => ({
    kind: "element",
    name,
    attributes,
    children,
});

export const elementsOf = (element: XmlElement) => element.children.filter((child) => child.kind === "element");

/** The element itself and everything inside it. */
export const withDescendants = (element: XmlElement): XmlElement[] => [element, ...elementsOf(element).flatMap(withDescendants)];

/** Reads one element. Throws when the text is not well-formed XML or holds more than elements, texts and comments. */
export function parseXml(text: string): XmlElement {
    const parser = new SaxesParser();
    const open: XmlElement[] = [];
    let root: XmlElement | undefined;
    const add = (node: XmlNode) => open.at(-1)?.children.push(node);
    const addText = (part: string) => {
        const last = open.at(-1)?.children.at(-1);
        if (last?.kind === "text") last.text += part;
        else add({ kind: "text", text: part });
    };

    parser.on("opentag", ({ name, attributes }) => {
        const element: XmlElement = { kind: "element", name, attributes: { ...attributes }, children: [] };
        add(element);
        root ??= element;
        open.push(element);
    });
    parser.on("closetag", () => open.pop());
    parser.on("text", addText);
    parser.on("cdata", addText);
    parser.on("comment", (comment) => {
        if (!open.length) throw new Error("A comment outside the element is not allowed.");
        add({ kind: "comment", text: comment });
    });
    parser.on("xmldecl", () => {
        throw new Error("An XML declaration is not allowed.");
    });
    parser.on("doctype", () => {
        throw new Error("A document type is not allowed.");
    });
    parser.on("processinginstruction", ({ target }) => {
        throw new Error(`The processing instruction "${target}" is not allowed.`);
    });
    parser.write(text).close();
    if (!root) throw new Error("There is no XML element.");
    return root;
}

const NOT_IN_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** A text without what XML cannot hold, such as a control character from a copied one. It would make the ribbon unreadable. */
export const fitForXml = (text: string): string => text.replace(NOT_IN_XML, "");

/** Line breaks and tabs are written as references: a reader would otherwise turn them into spaces or plain line feeds. */
const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\r": "&#13;", "\n": "&#10;", "\t": "&#9;" };
const escapeAll = (text: string, characters: RegExp) => text.replace(characters, (character) => ESCAPES[character] ?? character);

/** Reading it again gives the same tree. */
export function writeXml(node: XmlNode): string {
    if (node.kind === "text") return escapeAll(node.text, /[&<>\r]/g);
    if (node.kind === "comment") return `<!--${node.text}-->`;
    const attributes = Object.entries(node.attributes).map(([name, value]) => ` ${name}="${escapeAll(value, /[&<>"\r\n\t]/g)}"`);
    const start = `<${node.name}${attributes.join("")}`;
    return node.children.length ? `${start}>${node.children.map(writeXml).join("")}</${node.name}>` : `${start} />`;
}
