/**
 * The icon of a button, found the way the app finds it: only `ModernImage` counts. It names a web resource or one of
 * Microsoft's icons, which are image files or characters of a font. For no name or an unknown one the app shows a puzzle
 * piece, but not on a modern command without one. The names in microsoftIcons.json were read from the app; the pictures always come from the environment.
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
const PUZZLE_PIECE: ButtonIcon = { kind: "image", file: "Puzzle" };

/** The name in a ribbon for a picture of the environment. */
export const webResourceImage = (name: string) => `$webresource:${name}`;

/** Most modern commands name an icon of Microsoft with this in front. The app draws the same icon either way. */
const PREFIX = "$clientsvg:";
export const iconName = (image: string): string => image.replace(PREFIX, "");

export function iconOf(image = "", isModern = false): ButtonIcon {
    const modernImage = iconName(image);
    if (isModern && !modernImage) return { kind: "none" };
    if (modernImage.startsWith("$webresource:")) return { kind: "webResource", name: webResourceName(modernImage) };
    const file = IMAGES.get(modernImage);
    if (file) return { kind: "image", file };
    const character = GLYPHS.get(modernImage);
    return character ? { kind: "glyph", character } : PUZZLE_PIECE;
}

export const isMicrosoftIcon = (name: string): boolean => IMAGES.has(name) || GLYPHS.has(name);

/** The app knows these names, but its font lacks the characters. Whether they show anything depends on the fonts of the computer. */
const NOT_IN_FONT = ["AddFriend", "Chat", "Find", "GlobalFilterCollapse", "Import", "OfficeWaffle", "ScrollLeft", "ScrollRight"];
/** These are white or have no fill, so nobody sees them in the bar. */
const INVISIBLE = ["Clear_iOS", "More", "Search_iOS"];

/** A name for each of Microsoft's icons. Some have several; then it is the one of the file, or the shortest. */
export const MICROSOFT_ICONS: string[] = [...IMAGES, ...GLYPHS]
    .sort(([a, ofA], [b, ofB]) => Number(b === ofB) - Number(a === ofA) || a.length - b.length)
    .filter(([, picture], index, all) => all.findIndex((each) => each[1] === picture) === index)
    .map(([name]) => name)
    .filter((name) => ![...NOT_IN_FONT, ...INVISIBLE].includes(name))
    .sort((a, b) => a.localeCompare(b));
