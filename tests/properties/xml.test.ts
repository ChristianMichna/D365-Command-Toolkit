import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { parseXml, writeXml, type XmlElement, type XmlNode } from "../../src/core/xml/xml";

const name = fc.constantFrom("Button", "CustomAction", "EnableRule", "Unknown.Part", "x-1");
/** Everything XML 1.0 allows, with extra weight on the characters that break naive writers. */
const value = fc
    .array(fc.oneof(fc.constantFrom("&", "<", ">", '"', "'", "\n", "\r", "\t", "]]>", "&amp;", "ä", "日", "😀"), fc.string({ unit: "grapheme-ascii" })))
    .map((parts) => parts.join(""));
const attributes = fc.dictionary(fc.constantFrom("Id", "Location", "LabelText", "Sequence", "New"), value, { noNullPrototype: true });
const comment = fc.constantFrom(" note ", "a - b").map((text): XmlNode => ({ kind: "comment", text }));

const element: fc.Arbitrary<XmlElement> = fc.letrec<{ element: XmlElement }>((tie) => ({
    element: fc.record({
        kind: fc.constant("element" as const),
        name,
        attributes,
        children: fc
            .array(
                fc.oneof(
                    { maxDepth: 4 },
                    value.filter(Boolean).map((text): XmlNode => ({ kind: "text", text })),
                    comment,
                    tie("element"),
                ),
                { maxLength: 4 },
            )
            // The parser joins neighbouring texts, so a tree never holds two in a row.
            .map((nodes) => nodes.filter((node, index) => node.kind !== "text" || nodes[index - 1]?.kind !== "text")),
    }),
})).element;

describe("XML", () => {
    it("reads back exactly what it wrote, whatever the content", () => {
        fc.assert(
            fc.property(element, (tree) => {
                expect(parseXml(writeXml(tree))).toEqual(tree);
            }),
        );
    });

    it.each([
        ["an element that is not closed", "<A><B></A>"],
        ["a second root", "<A/><B/>"],
        ["a doubled attribute", '<A Id="1" Id="2"/>'],
        ["a bare ampersand", '<A Id="a & b"/>'],
        ["an unknown entity", "<A>&nbsp;</A>"],
        ["a document type", '<!DOCTYPE A [<!ENTITY x "y">]><A>&x;</A>'],
        ["a processing instruction", "<A><?do it?></A>"],
        ["a comment outside the element", "<!-- a --><A/>"],
        ["an XML declaration", '<?xml version="1.0"?><A/>'],
        ["no element", "  "],
    ])("refuses %s", (_what, text) => {
        expect(() => parseXml(text)).toThrow();
    });
});
