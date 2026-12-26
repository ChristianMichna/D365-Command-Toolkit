/** Lets the user choose the icon of a button: a picture of the environment or one of Microsoft's. Every one is shown as the app draws it. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { UploadState } from "../../app/uploadStore";
import type { RibbonState } from "../../app/ribbonStore";
import { iconOf, MICROSOFT_ICONS, MICROSOFT_ICONS_AT_TOP, webResourceImage } from "../../core/ribbon/icon";
import { useMessages } from "../i18n";
import { ButtonIcon } from "./ButtonIcon";
import { DoneButton, Panel } from "./Details";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

/** More than Microsoft has, so that only a large environment needs the search. */
const MOST = 400;

/** As in the style of the grid. */
const COLUMNS = 3;

/** What stands below a picture: the end of its name, without the ending of the file. */
const shortName = (name: string) => name.replace(/^.*\/(?=.)/, "").replace(/\.svg$/i, "");

interface Props {
    button: string;
    /** The bar at the very top draws Microsoft's icons in its own way. */
    isAtTop: boolean;
    /** What the button has now. Null for no icon, or one nobody knows. */
    current: string | null;
    /** Whether a button of Microsoft has its own icon. Missing for own buttons. */
    isOriginal?: boolean;
    icons: RibbonState["icons"];
    loadIcons: RibbonState["loadIcons"];
    loadPictures: RibbonState["loadPictures"];
    upload: UploadState["upload"];
    /** The solution a new picture goes into. */
    solution: string;
    onUpload: (file: File) => void;
    /** Tells whether a picture is likely to be the one: those come first. */
    isLikely: (name: string) => boolean;
    /** Null for no icon, or for the own one of a button of Microsoft. */
    onPick: (image: string | null) => void;
    onDone: () => void;
}

export function IconPicker({
    button,
    isAtTop,
    current,
    isOriginal,
    icons,
    loadIcons,
    loadPictures,
    upload,
    solution,
    onUpload,
    isLikely,
    onPick,
    onDone,
}: Props) {
    const { iconPicker: m, pickList } = useMessages();
    const [source, setSource] = useState<"webResources" | "microsoft">(() =>
        current === null || iconOf(current).kind === "webResource" ? "webResources" : "microsoft",
    );
    const [text, setText] = useState("");
    const isUploading = upload?.result.status === "loading";
    const uploaded = upload?.result.status === "ready" ? upload.result.value : null;
    useEffect(() => {
        if (source === "webResources") void loadIcons();
    }, [source, loadIcons]);

    // The current icon may be far down.
    const grid = useRef<HTMLDivElement>(null);
    const isReady = source === "microsoft" || icons.status === "ready";
    const scrollToCurrent = () => {
        const tile = grid.current?.querySelector<HTMLElement>("[aria-pressed=true]");
        if (grid.current && tile) grid.current.scrollTop = tile.offsetTop - grid.current.offsetTop;
    };
    useEffect(scrollToCurrent, [source, isReady]);
    useEffect(() => {
        if (uploaded) scrollToCurrent();
    }, [uploaded]);

    // What the button had when the user came stays in sight, even if the list would not have it.
    const [first] = useState(() => (current === null ? null : iconOf(current)));
    const isFirst = (name: string) => first?.kind === "webResource" && first.name.toLowerCase() === name.toLowerCase();
    const loaded = icons.status === "ready" ? icons.value : [];
    const names = first?.kind === "webResource" && !loaded.some(isFirst) ? [first.name, ...loaded] : loaded;
    const rank = (name: string) => (isFirst(name) ? 0 : isLikely(name) ? 1 : 2);
    const entries =
        source === "microsoft"
            ? (isAtTop ? MICROSOFT_ICONS_AT_TOP : MICROSOFT_ICONS).map((image) => ({ image, name: image, below: image }))
            : [...names]
                  .sort((a, b) => rank(a) - rank(b))
                  .map((name) => ({
                      image: webResourceImage(name),
                      name,
                      below: shortName(name),
                  }));
    const found = entries.filter(({ name }) => name.toLowerCase().includes(text.trim().toLowerCase()));
    const shown = found.slice(0, MOST);

    const wanted = source === "webResources" ? shown.map(({ name }) => name).join("\n") : "";
    useEffect(() => void (wanted && loadPictures(wanted.split("\n"))), [wanted, loadPictures]);

    // Several names may stand for the same picture, and the app finds a file whatever its case.
    const drawn = (image: string) => iconOf(image, { isAtTop });
    const keyOf = (image: string) => JSON.stringify(drawn(image)).toLowerCase();
    const picked = current === null ? null : keyOf(current);
    /** Another name of the same picture would only be a change nobody sees. */
    const pick = (image: string) => {
        if (keyOf(image) !== picked) onPick(image);
    };
    // The keyboard passes hundreds of icons in one step. The arrows go through them.
    const [reached, setReached] = useState<string>();
    const placeOf = (key: string | null | undefined) => shown.findIndex(({ image }) => keyOf(image) === key);
    const stop = [placeOf(reached), placeOf(picked), 0].find((place) => place >= 0);
    const moveFocus = (event: KeyboardEvent<HTMLElement>) => {
        const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[event.key];
        const tiles = [...event.currentTarget.querySelectorAll("button")];
        const next = by && tiles[tiles.findIndex((tile) => tile === document.activeElement) + by];
        if (!next) return;
        event.preventDefault();
        next.focus();
    };
    const chooser = useRef<HTMLInputElement>(null);
    const bring = (file: File) => {
        // Where the new picture will stand.
        setSource("webResources");
        setText("");
        onUpload(file);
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
            <div ref={grid} className="icon-grid" role="group" aria-label={m.icons} onKeyDown={moveFocus}>
                {shown.map(({ image, name, below }, index) => (
                    <button
                        key={image}
                        type="button"
                        className="icon-choice"
                        tabIndex={index === stop ? 0 : -1}
                        onFocus={() => setReached(keyOf(image))}
                        title={name}
                        aria-pressed={keyOf(image) === picked}
                        onClick={() => pick(image)}
                    >
                        <ButtonIcon icon={drawn(image)} />
                        <span>{below}</span>
                    </button>
                ))}
            </div>
            {found.length > MOST && <p className="hint">{pickList.more(found.length - MOST)}</p>}
            <input
                ref={chooser}
                type="file"
                accept=".svg"
                hidden
                aria-label={m.upload}
                onChange={({ target }) => {
                    const [file] = target.files ?? [];
                    if (file) bring(file);
                    // The same file counts again, for example after it was changed.
                    target.value = "";
                }}
            />
            <button type="button" className="button two-lines" aria-disabled={isUploading} onClick={() => !isUploading && chooser.current?.click()}>
                <Icon name="plus" />
                <span className="row-text wrap">
                    <span>{isUploading ? m.uploading : m.upload}</span>
                    <span className="secondary">{m.uploadHint(solution)}</span>
                </span>
            </button>
            <button type="button" className="button two-lines" aria-pressed={isOriginal ?? current === null} onClick={() => onPick(null)}>
                <span className="row-text wrap">
                    <span>{isOriginal === undefined ? m.none : m.original}</span>
                    {isOriginal === undefined && <span className="secondary">{m.noneHint}</span>}
                </span>
            </button>
            <DoneButton onDone={onDone} />
        </Panel>
    );
}
