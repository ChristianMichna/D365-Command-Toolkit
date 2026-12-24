/**
 * The icon of a button, found the way the app finds it: only `ModernImage` counts. It names a web resource or one of
 * Microsoft's icons, which are image files or characters of a font. For no name or an unknown one the app shows a puzzle
 * piece. The names in microsoftIcons.json were read from the app; the pictures always come from the environment.
 */
import { webResourceName } from "./conditions";
import microsoftIcons from "./microsoftIcons.json";

export type ButtonIcon =
    | { kind: "webResource"; name: string }
    /** An image file of the app, without its ending. */
    | { kind: "image"; file: string }
    /** A character of the icon font of the app. */
    | { kind: "glyph"; character: string };

const IMAGES = new Map(Object.entries(microsoftIcons.images));
const GLYPHS = new Map(Object.entries(microsoftIcons.glyphs));
const PUZZLE_PIECE: ButtonIcon = { kind: "image", file: "Puzzle" };

export function iconOf(modernImage = ""): ButtonIcon {
    if (modernImage.startsWith("$webresource:")) return { kind: "webResource", name: webResourceName(modernImage) };
    const file = IMAGES.get(modernImage);
    if (file) return { kind: "image", file };
    const character = GLYPHS.get(modernImage);
    return character ? { kind: "glyph", character } : PUZZLE_PIECE;
}
