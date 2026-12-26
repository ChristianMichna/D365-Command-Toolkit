/**
 * The real icon of a button, on a light tile because it is drawn for the light bar of the app. The tool never puts one
 * of its own icons there: a picture it cannot get is shown as missing. Pictures from the environment are only ever
 * drawn as images, so nothing inside them can run.
 */
import { createContext, useContext, useEffect, useState } from "react";
import type { ButtonIcon as IconReference } from "../../core/ribbon/icon";
import type { Pictures } from "../../core/webResources";
import { useMessages } from "../i18n";

type FontState = "loading" | "ready" | "failed";

interface IconSources {
    /** The address of the environment, undefined while it is not known yet and null when it never will be. */
    environmentUrl: string | null | undefined;
    pictures: Pictures;
    font: FontState;
}
export const IconSourcesContext = createContext<IconSources>({ environmentUrl: null, pictures: {}, font: "failed" });

/** Loads the font the app draws some of Microsoft's icons with. */
export function useAppFont(environmentUrl: string | null | undefined): FontState {
    const [state, setState] = useState<FontState>("loading");
    useEffect(() => {
        if (!environmentUrl) return;
        const font = new FontFace("App icons", `url("${environmentUrl}/uclient/resources/styles/CRMMDL2.woff")`);
        void font.load().then(
            () => {
                document.fonts.add(font);
                setState("ready");
            },
            () => setState("failed"),
        );
    }, [environmentUrl]);
    return environmentUrl === null ? "failed" : state;
}

export function ButtonIcon({ icon }: { icon: IconReference }) {
    const m = useMessages();
    const { environmentUrl, pictures, font } = useContext(IconSourcesContext);
    const [brokenSource, setBrokenSource] = useState<string>();

    const missing = (
        <span className="button-icon lost" role="img" aria-label={m.iconMissing} title={m.iconMissing}>
            ?
        </span>
    );

    if (icon.kind === "unknown") {
        return (
            <span className="button-icon lost" role="img" aria-label={m.iconUnknown} title={m.iconUnknown}>
                ?
            </span>
        );
    }
    if (icon.kind === "none") return <span className="button-icon" />;
    if (icon.kind === "glyph") {
        if (font === "failed") return missing;
        return (
            <span className="button-icon glyph" aria-hidden="true">
                {font === "ready" && icon.character}
            </span>
        );
    }
    // Null when it cannot be had, undefined while it is on its way.
    const image = icon.kind === "webResource" ? pictures[icon.name] : environmentUrl && `${environmentUrl}/uclient/resources/images/${icon.file}.svg`;
    if (image === null || (image && image === brokenSource)) return missing;
    return <span className="button-icon">{image && <img src={image} alt="" loading="lazy" onError={() => setBrokenSource(image)} />}</span>;
}
