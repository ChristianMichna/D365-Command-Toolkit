/**
 * The icon of a button, found the way the app finds it: only `ModernImage` counts. It names a web resource or one of
 * Microsoft's icons, which are image files or characters of a font. For no name or an unknown one the app shows a puzzle
 * piece, but not on a modern command without one. The bar at the very top draws nearly all of them with the font. The names in
 * microsoftIcons.json were read from the app; the pictures always come from the environment.
 */
import { webResourceName } from "./conditions";
import microsoftIcons from "./microsoftIcons.json";

export type ButtonIcon =
    | { kind: "webResource"; name: string }
    /** An image file of the app, without its ending. */
    | { kind: "image"; file: string }
    /** A character of the icon font of the app. */
    | { kind: "glyph"; character: string }
    /** The app leaves the space blank. */
    | { kind: "none" }
    /** Only the environment knows it. */
    | { kind: "unknown" };

const IMAGES = new Map(Object.entries(microsoftIcons.images));
const GLYPHS = new Map(Object.entries(microsoftIcons.glyphs));
/** The characters at the very top for what is an image file elsewhere. Without an entry it is a puzzle piece there, and an empty one shows nothing. */
const AT_TOP = new Map(Object.entries(microsoftIcons.atTop));
const PUZZLE_PIECE: ButtonIcon = { kind: "image", file: "Puzzle" };

/** The name in a ribbon for a picture of the environment. */
export const webResourceImage = (name: string) => `$webresource:${name}`;

/** Most modern commands name an icon of Microsoft with this in front. The app draws the same icon either way. */
const PREFIX = "$clientsvg:";
export const iconName = (image: string): string => image.replace(PREFIX, "");

const glyph = (character: string): ButtonIcon => ({ kind: "glyph", character });

function microsoftIconAtTop(name: string): ButtonIcon {
    const character = AT_TOP.get(name) ?? (IMAGES.has(name) ? undefined : GLYPHS.get(name)) ?? microsoftIcons.glyphs.Puzzle;
    return character ? glyph(character) : { kind: "none" };
}

export function iconOf(image = "", { isModern = false, isAtTop = false } = {}): ButtonIcon {
    const modernImage = iconName(image);
    if (isModern && !modernImage) return { kind: "none" };
    if (modernImage.startsWith("$webresource:")) return { kind: "webResource", name: webResourceName(modernImage) };
    if (isAtTop) return microsoftIconAtTop(modernImage);
    const file = IMAGES.get(modernImage);
    if (file) return { kind: "image", file };
    const character = GLYPHS.get(modernImage);
    return character ? glyph(character) : PUZZLE_PIECE;
}

/** What the app draws at the very top beside the buttons of the ribbon, in the order of the app. */
export const HEADER_BUTTONS = ["search", "add", "filter", "settings", "help"] as const;
export type HeaderButton = (typeof HEADER_BUTTONS)[number];
export const HEADER_ICONS: Record<HeaderButton, ButtonIcon> = {
    search: glyph("\ue721"),
    add: glyph("\ue710"),
    filter: glyph("\ue71c"),
    settings: glyph("\ue713"),
    help: glyph("\ue897"),
};

export const isMicrosoftIcon = (name: string): boolean => IMAGES.has(name) || GLYPHS.has(name);

/** The app knows these names, but its font lacks the characters. Whether they show anything depends on the fonts of the computer. */
const NOT_IN_FONT = ["AddFriend", "Chat", "Find", "GlobalFilterCollapse", "Import", "OfficeWaffle", "ScrollLeft", "ScrollRight"];
/** These are white or have no fill, so nobody sees them in the bar. */
const INVISIBLE = ["Clear_iOS", "More", "Search_iOS"];

/** A name for each picture. Some have several; then it is the one of the file, or the shortest. */
const namesOf = (pictures: Array<[name: string, picture: string]>): string[] =>
    pictures
        .sort(([a, ofA], [b, ofB]) => Number(b === ofB) - Number(a === ofA) || a.length - b.length)
        .filter(([, picture], index, all) => all.findIndex((each) => each[1] === picture) === index)
        .map(([name]) => name)
        .filter((name) => ![...NOT_IN_FONT, ...INVISIBLE].includes(name))
        .sort((a, b) => a.localeCompare(b));
export const MICROSOFT_ICONS = namesOf([...IMAGES, ...GLYPHS]);
export const MICROSOFT_ICONS_AT_TOP = namesOf([...AT_TOP, ...[...GLYPHS].filter(([name]) => !IMAGES.has(name))].filter(([, character]) => character !== ""));
