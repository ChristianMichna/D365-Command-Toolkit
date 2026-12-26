/** How the parts of a ribbon stand for the rows of modern commands. `modernCommands.ts` makes them from rows, `modernRows.ts` rows from them. */
import type { OwnRibbon, RibbonPart } from "./ownRibbon";

/** The attribute of every part that stands for a modern command or a rule of one. Dataverse keeps those apart from the ribbon. */
export const MODERN = "modern";
export const isModernPart = ({ xml }: Pick<RibbonPart, "xml">): boolean => xml.attributes[MODERN] !== undefined;
/** What the ribbon itself holds. */
export const ofRibbon = (ribbon: OwnRibbon): OwnRibbon => ({ ...ribbon, parts: ribbon.parts.filter((part) => !isModernPart(part)) });
export const ofModern = (ribbon: OwnRibbon): OwnRibbon => ({ ...ribbon, parts: ribbon.parts.filter(isModernPart) });

/** What a row can be, by the element of the ribbon that is the same. A menu holds groups, and those hold its entries. */
export const ROW_TYPES = { Button: 0, FlyoutAnchor: 1, SplitButton: 2, MenuSection: 3 };
export const RULE_ROW_TYPES = { EnableRule: 0, DisplayRule: 1 };
/** The relationship of a command and its rules. Dataverse gives it the same name on both sides. */
export const HAS_RULE = "appaction_appactionrule_classicrules";
/** What decides whether a button appears, and what a click does. */
export const BY = { nothing: 0, formula: 1, rules: 2 };
export const RUNS = { nothing: 0, formula: 1, script: 2 };

/** The attributes of a control for what a row says. */
export const TEXT_COLUMNS = {
    LabelText: "buttonlabeltext",
    ToolTipTitle: "buttontooltiptitle",
    ToolTipDescription: "buttontooltipdescription",
    Alt: "buttonaccessibilitytext",
    /** The heading of a group in a menu. The ribbon has no word for it. */
    grouptitle: "grouptitle",
} as const;
export type TextColumn = (typeof TEXT_COLUMNS)[keyof typeof TEXT_COLUMNS];
/**
 * The ribbon has no word for these. An element keeps them under their own names, so that a deleted button can come back whole. The value is
 * what a row has that says nothing.
 */
export const KEPT_COLUMNS = {
    hidden: false,
    isdisabled: false,
    buttonsequencepriority: null,
    clienttype: null,
    isgrouptitlehidden: false,
} as const;
/** Either of them keeps a command out of the app. */
export const OFF_COLUMNS = ["hidden", "isdisabled"] as const;
/** The formula of a click and the one that decides whether the button appears. The tool cannot read what is in them. */
export const FORMULA_COLUMNS = {
    click: [
        "_onclickeventformulacomponentlibraryid_value",
        "onclickeventformulacomponentlibrary",
        "onclickeventformulacomponentname",
        "onclickeventformulafunctionname",
    ],
    visibility: [
        "_visibilityformulacomponentlibraryid_value",
        "visibilityformulacomponentlibrary",
        "visibilityformulacomponentname",
        "visibilityformulafunctionname",
    ],
} as const;
/** Holds the parameters of a click word for word where the ribbon cannot say them. */
export const PARAMETERS = "onclickeventjavascriptparameters";
/** The icon of Microsoft on a button that shows a web resource instead. */
export const FONT_ICON = "fonticon";
/** The name of a row, where somebody has given it another one than the tool would. */
export const ROW_NAME = "rowname";
/** The one the tool gives, from the unique name. */
export const rowNameOf = (id: string): string => id.replace(/!.*/, "");
/** On a button for only one app: its name and its id. */
export const APP = { name: "app", id: "appid" };

/** The number of a button counts within its group: 100100057 is the button 57 in the group 10 of the tab 100. */
export const BUTTONS_IN_GROUP = 10_000;
