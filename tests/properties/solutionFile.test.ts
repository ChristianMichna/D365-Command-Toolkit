import fc from "fast-check";
import { expect, it } from "vitest";
import { partOf } from "../../src/core/ribbon/ownRibbon";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { readFile, ribbonFile } from "../../src/core/ribbon/solutionFile";
import type { XmlElement } from "../../src/core/xml/xml";

const text = fc.string({ unit: "binary" }).filter((value) => !/[^\t\n\r -\uFFFD]|\uFFFE|\uFFFF|[\uD800-\uDFFF]/.test(value));
const element = (name: string, attributes: Record<string, string>, children: XmlElement[] = []): XmlElement => ({
    kind: "element",
    name,
    attributes,
    children,
});

const ID_ATTRIBUTES = { HideCustomAction: "HideActionId", TabDisplayRule: "TabCommand" } as Record<string, string>;
const KINDS = ["CustomAction", "HideCustomAction", "GroupTemplate", "CommandDefinition", "TabDisplayRule", "DisplayRule", "EnableRule", "LocLabel"];
/** Parts of every kind with any text in them. The rules inside a command have the names of parts themselves. */
const part = fc
    .record({ kind: fc.constantFrom(...KINDS), id: text.filter(Boolean), value: text })
    .map(({ kind, id, value }) =>
        partOf(element(kind, { [ID_ATTRIBUTES[kind] ?? "Id"]: id }, [element("EnableRules", {}, [element("EnableRule", { Id: value })])])),
    );

it("puts every part of a ribbon into the import file, whatever is in it", () => {
    fc.assert(
        fc.property(fc.uniqueArray(part, { selector: ({ id, xml }) => `${xml.name}|${id}`, maxLength: 12 }), (parts) => {
            const ribbon = { table: "cmdkit_lab", parts };
            const read = readFile(ribbonFile(ribbon));
            expect(read.ribbon?.parts).toHaveLength(parts.length);
            expect(changesBetween(ribbon, read.ribbon!)).toEqual([]);
        }),
    );
});

it("gives no file for a ribbon it cannot hold, because an import deletes what is missing", () => {
    const parts = [{ id: "x", xml: element("Unknown", { Id: "x" }) }];
    expect(() => ribbonFile({ table: "cmdkit_lab", parts })).toThrow("does not hold exactly the ribbon");
});
