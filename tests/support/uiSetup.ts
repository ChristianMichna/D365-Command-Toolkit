import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// jsdom has no layout and does not know this class.
globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

/** The window is wide enough for everything, until a test says otherwise. */
globalThis.matchMedia = (query) => Object.assign(new EventTarget(), { matches: false, media: query }) as MediaQueryList;

/** New browsers answer with a promise, which an effect must not return. */
Object.assign(Element.prototype, { scrollIntoView: () => Promise.resolve() });

/** jsdom has no pointer capture. A test sends the events to the element itself. */
Object.assign(Element.prototype, { setPointerCapture: () => {} });

/** jsdom has no fonts. This one loads at once. */
class LoadedFont {
    load() {
        return Promise.resolve(this);
    }
}
Object.assign(globalThis, { FontFace: LoadedFont });
Object.defineProperty(document, "fonts", { value: new Set() });
