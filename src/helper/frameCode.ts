/* eslint-disable @typescript-eslint/unbound-method -- Here the methods of the browser are taken and replaced on purpose. All are called with their `this`. */
/**
 * A frame whose page comes with it as text (`srcdoc`, or an address with `javascript:`) would run its scripts before anybody can look into it. So it stays
 * empty, however a script makes it.
 */
import type { Realm, Reports } from "./guard";

export const nativeOf = <T>(prototype: object, name: string) => Object.getOwnPropertyDescriptor(prototype, name) as TypedPropertyDescriptor<T> | undefined;

const isCode = (name: string, value: string) => {
    if (/^srcdoc$/i.test(name)) return true;
    return /^src$/i.test(name) && URL.canParse(value) && new URL(value).protocol === "javascript:";
};
/** An old way to say "empty". */
const isEmpty = (code: string) => /^\s*javascript:\s*(false|void\(?\s*0\)?|''|"")?\s*;?\s*$/i.test(code);

type Refuse = (code: string) => void;
/** Takes the code out of the frames in a piece of markup. */
type Clean = (markup: unknown) => string;

function cleaner(realm: Realm, refuse: Refuse): Clean {
    const setMarkup = nativeOf<string>(realm.Element.prototype, "innerHTML")?.set;
    const cleanTag = (tag: string) => {
        const inert = realm.document.createElement("template");
        setMarkup?.call(inert, tag);
        const frame = inert.content.firstElementChild;
        const codes = [...(frame?.attributes ?? [])].filter(({ name, value }) => isCode(name, value));
        if (!frame || !codes.length) return tag;
        for (const { name, value } of codes) {
            refuse(value);
            frame.removeAttribute(name);
        }
        return frame.outerHTML.replace(/<\/iframe>$/, "");
    };
    return (markup) => String(markup).replace(/<iframe(?=[\s/>])(?:"[^"]*"|'[^']*'|[^"'>])*>/gi, cleanTag);
}

function guardAttributes({ HTMLIFrameElement, Element }: Realm, refuse: Refuse) {
    for (const name of ["src", "srcdoc"] as const) {
        const native = nativeOf<string>(HTMLIFrameElement.prototype, name);
        if (!native) continue;
        Object.defineProperty(HTMLIFrameElement.prototype, name, {
            ...native,
            set(this: HTMLIFrameElement, value: string) {
                if (isCode(name, value)) refuse(value);
                else native.set?.call(this, value);
            },
        });
    }
    const { setAttribute, setAttributeNS, setAttributeNode } = Element.prototype;
    Element.prototype.setAttribute = function (name, value) {
        if (this.localName === "iframe" && isCode(name, value)) refuse(value);
        else setAttribute.call(this, name, value);
    };
    Element.prototype.setAttributeNS = function (space, name, value) {
        if (this.localName === "iframe" && isCode(name, value)) refuse(value);
        else setAttributeNS.call(this, space, name, value);
    };
    Element.prototype.setAttributeNode = function (attribute) {
        if (this.localName !== "iframe" || !isCode(attribute.name, attribute.value)) return setAttributeNode.call(this, attribute);
        refuse(attribute.value);
        return null;
    };
}

function guardMarkup({ Element, DOMParser, Range, ShadowRoot }: Realm, clean: Clean) {
    for (const [prototype, name] of [
        [Element.prototype, "innerHTML"],
        [Element.prototype, "outerHTML"],
        [ShadowRoot.prototype, "innerHTML"],
    ] as const) {
        const native = nativeOf<string>(prototype, name);
        if (!native) continue;
        Object.defineProperty(prototype, name, {
            ...native,
            set(this: Element, value: string | null) {
                native.set?.call(this, value === null ? "" : clean(value));
            },
        });
    }
    for (const prototype of [Element.prototype, ShadowRoot.prototype]) {
        const { setHTMLUnsafe } = prototype as { setHTMLUnsafe?: (markup: string) => void };
        // Not every browser has it.
        if (!setHTMLUnsafe) continue;
        prototype.setHTMLUnsafe = function (markup) {
            setHTMLUnsafe.call(this, clean(markup));
        };
    }
    const { insertAdjacentHTML } = Element.prototype;
    Element.prototype.insertAdjacentHTML = function (position, markup) {
        insertAdjacentHTML.call(this, position, clean(markup));
    };
    const { parseFromString } = DOMParser.prototype;
    DOMParser.prototype.parseFromString = function (markup, type) {
        return parseFromString.call(this, type === "text/html" ? clean(markup) : markup, type);
    };
    const { createContextualFragment } = Range.prototype;
    Range.prototype.createContextualFragment = function (markup) {
        return createContextualFragment.call(this, clean(markup));
    };
}

export function guardFrameCode(realm: Realm, { opened }: Pick<Reports, "opened">): Clean {
    const refuse = (code: string) => {
        if (!isEmpty(code)) opened(code.slice(0, 200));
    };
    const clean = cleaner(realm, refuse);
    guardAttributes(realm, refuse);
    guardMarkup(realm, clean);
    return clean;
}
