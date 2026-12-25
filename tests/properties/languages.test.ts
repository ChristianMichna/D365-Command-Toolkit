/** Whoever changes a text in one language takes nothing away from anybody else. */
import fc from "fast-check";
import { expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { followersOf, setText, textsOf, type TextAttribute } from "../../src/core/ribbon/editing";
import { loadOwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { withAttribute } from "../../src/core/ribbon/ribbonEdits";
import { edited } from "../support/drafts";
import { buttonOf } from "../support/openLab";
import { LAB } from "../support/publishing";

const LANGUAGES = ["1033", "1031", "1036"];
const ATTRIBUTES: TextAttribute[] = ["LabelText", "ToolTipTitle", "ToolTipDescription"];
const BUTTONS = [buttonOf("R1"), buttonOf("R2")];
const lab = await loadOwnRibbon(createFakeDataverseClient(), LAB.name);

const german = '<Title description="Zwei" languagecode="1031" /></Titles>';
/** Written into the button or a text of its own, shared with the other button or with the tooltip. */
const stored = fc.constantFrom("Eins", "Zwei", "$LocLabels:cmdkit.lab.R1.Label", "$LocLabels:cmdkit.lab.R2.Label");
const starts = fc.tuple(fc.boolean(), stored, stored, stored);
const ribbonWith = ([isTranslated, ...texts]: [boolean, ...string[]]) => {
    const start = isTranslated ? edited(lab, "cmdkit.lab.R1.Label", "</Titles>", german) : lab;
    return ATTRIBUTES.reduce((ribbon, name, index) => withAttribute(ribbon, buttonOf("R1"), name, texts[index]!), start);
};
const edits = fc.array(
    fc.record({
        button: fc.constantFrom(...BUTTONS),
        attribute: fc.constantFrom(...ATTRIBUTES),
        language: fc.constantFrom(...LANGUAGES),
        text: fc.constantFrom("Eins", "Zwei", "Drei"),
        areKnown: fc.boolean(),
    }),
    { maxLength: 6 },
);

it("changes what the user asked for, and nothing in another language", () => {
    fc.assert(
        fc.property(starts, edits, (start, all) => {
            all.reduce((ribbon, { button, attribute, language, text, areKnown }) => {
                const next = setText(ribbon, button, { attribute, language }, text, null, areKnown ? LANGUAGES : []);
                const said = (of: typeof ribbon, ...[who, what, spoken]: [typeof button, TextAttribute, string]) =>
                    textsOf(of, who, what).find((each) => [null, spoken].includes(each.language))?.text;
                const wasForAll = (what: TextAttribute) => textsOf(ribbon, button, what)[0]?.language === null;
                expect(said(next, button, attribute, language)).toBe(text);
                const label = said(ribbon, button, "LabelText", language);
                // The window tells beforehand which tooltips change with the label.
                for (const what of attribute === "LabelText" && label && label !== text ? ATTRIBUTES.slice(1) : []) {
                    const texts = (name: TextAttribute) => textsOf(ribbon, button, name);
                    const follows = followersOf(texts("LabelText"), texts(what), language, areKnown ? LANGUAGES : []).length > 0;
                    expect(
                        LANGUAGES.some((spoken) => said(next, button, what, spoken) !== said(ribbon, button, what, spoken)),
                        what,
                    ).toBe(follows);
                }
                for (const who of BUTTONS)
                    for (const what of ATTRIBUTES)
                        for (const spoken of LANGUAGES) {
                            const goesAlong = who === button && (what === attribute || attribute === "LabelText");
                            if (goesAlong && (spoken === language || (!areKnown && [what, attribute].some(wasForAll)))) continue;
                            expect(said(next, who, what, spoken), `${who.id} ${what} ${spoken}`).toBe(said(ribbon, who, what, spoken));
                        }
                return next;
            }, ribbonWith(start));
        }),
    );
});
