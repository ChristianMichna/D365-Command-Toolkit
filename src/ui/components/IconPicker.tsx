/** Lets the user choose the icon of a button: a picture of the environment or one of Microsoft's. Every one is shown as the app draws it. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import { iconOf, MICROSOFT_ICONS, webResourceImage } from "../../core/ribbon/icon";
import { useMessages } from "../i18n";
import { ButtonIcon } from "./ButtonIcon";
import { DoneButton, Panel } from "./Details";
import { LoadState } from "./LoadState";

/** More than Microsoft has, so that only a large environment needs the search. */
const MOST = 400;

/** What stands below a picture: the end of its name, without the ending of the file. */
const shortName = (name: string) => name.replace(/^.*\/(?=.)/, "").replace(/\.svg$/i, "");

interface Props {
    button: string;
    /** What the ribbon says now. Null for no icon. */
    current: string | null;
    icons: RibbonState["icons"];
    loadIcons: RibbonState["loadIcons"];
    loadPictures: RibbonState["loadPictures"];
    /** Tells whether a picture is likely to be the one: those come first. */
    isLikely: (name: string) => boolean;
    onPick: (image: string | null) => void;
    onDone: () => void;
}

export function IconPicker({ button, current, icons, loadIcons, loadPictures, isLikely, onPick, onDone }: Props) {
    const { iconPicker: m, pickList } = useMessages();
    const [source, setSource] = useState<"webResources" | "microsoft">(() =>
        current === null || iconOf(current).kind === "webResource" ? "webResources" : "microsoft",
    );
    const [text, setText] = useState("");
    useEffect(() => {
        if (source === "webResources") void loadIcons();
    }, [source, loadIcons]);

    // The current icon may be far down.
    const grid = useRef<HTMLDivElement>(null);
    const isReady = source === "microsoft" || icons.status === "ready";
    useEffect(() => {
        const tile = grid.current?.querySelector<HTMLElement>("[aria-pressed=true]");
        if (grid.current && tile) grid.current.scrollTop = tile.offsetTop - grid.current.offsetTop;
    }, [source, isReady]);

    const names = icons.status === "ready" ? icons.value : [];
    const entries =
        source === "microsoft"
            ? MICROSOFT_ICONS.map((image) => ({ image, name: image, below: image }))
            : [...names.filter(isLikely), ...names.filter((name) => !isLikely(name))].map((name) => ({
                  image: webResourceImage(name),
                  name,
                  below: shortName(name),
              }));
    const found = entries.filter(({ name }) => name.toLowerCase().includes(text.trim().toLowerCase()));
    const shown = found.slice(0, MOST);

    const wanted = source === "webResources" ? shown.map(({ name }) => name).join("\n") : "";
    useEffect(() => void (wanted && loadPictures(wanted.split("\n"))), [wanted, loadPictures]);

    // Several names may stand for the same picture, and the app finds a file whatever its case.
    const keyOf = (image: string) => JSON.stringify(iconOf(image)).toLowerCase();
    const picked = useMemo(() => (current === null ? null : keyOf(current)), [current]);
    /** Another name of the same picture would only be a change nobody sees. */
    const pick = (image: string) => {
        if (keyOf(image) !== picked) onPick(image);
    };
    return (
        <Panel kicker={button} title={m.title}>
            <div className="segments wide" role="group" aria-label={m.source}>
                {(["webResources", "microsoft"] as const).map((each) => (
                    <button key={each} type="button" aria-pressed={source === each} onClick={() => setSource(each)}>
                        {m.sources[each]}
                    </button>
                ))}
            </div>
            <input type="search" className="field" placeholder={m.find} aria-label={m.find} value={text} onChange={(event) => setText(event.target.value)} />
            {source === "webResources" && <LoadState of={icons} onRetry={() => void loadIcons()} />}
            {isReady && !found.length && (
                <p className="hint">
                    {pickList.nothingFound} {m.hints[source]}
                </p>
            )}
            <div ref={grid} className="icon-grid" role="group" aria-label={m.icons}>
                {shown.map(({ image, name, below }) => (
                    <button key={image} type="button" className="icon-choice" title={name} aria-pressed={keyOf(image) === picked} onClick={() => pick(image)}>
                        <ButtonIcon icon={iconOf(image)} />
                        <span>{below}</span>
                    </button>
                ))}
            </div>
            {found.length > MOST && <p className="hint">{pickList.more(found.length - MOST)}</p>}
            <button type="button" className="button two-lines" aria-pressed={current === null} onClick={() => onPick(null)}>
                <span className="row-text wrap">
                    <span>{m.none}</span>
                    <span className="secondary">{m.noneHint}</span>
                </span>
            </button>
            <DoneButton onDone={onDone} />
        </Panel>
    );
}
