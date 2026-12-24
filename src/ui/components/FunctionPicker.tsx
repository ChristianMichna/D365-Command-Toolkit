/** Lets the user choose what a click calls: the file, the function in it, and what the function gets. */
import { useEffect, useState, type ReactNode } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import type { FunctionCall, Passes } from "../../core/ribbon/commandEditing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Action } from "../../core/ribbon/ownChains";
import { useMessages } from "../i18n";
import { focusAround } from "../focusAround";
import { DoneButton, Panel } from "./Details";
import { LoadState } from "./LoadState";
import { PickList } from "./PickList";
import { TextField } from "./TextField";

/** What makes sense at each place, the usual one first. */
const PASSES: Record<BarLocation, Array<Passes | null>> = {
    form: ["PrimaryControl", null],
    view: ["SelectedControlSelectedItemIds", "SelectedControl", null],
    subgrid: ["SelectedControlSelectedItemIds", "SelectedControl", "PrimaryControl", null],
};

interface Props {
    button: string;
    location: BarLocation;
    /** What the click calls now. */
    current: Extract<Action, { kind: "javascript" }> | null;
    scripts: RibbonState["scripts"];
    functions: RibbonState["functions"];
    loadScripts: RibbonState["loadScripts"];
    loadFunctions: RibbonState["loadFunctions"];
    /** Tells whether a file is likely to be the one: those come first. */
    isLikely: (script: string) => boolean;
    onPick: (call: FunctionCall) => void;
    onDone: () => void;
    /** What is wrong with the button. */
    children: ReactNode;
}

export function FunctionPicker({ button, location, current, scripts, functions, loadScripts, loadFunctions, isLikely, onPick, onDone, children }: Props) {
    const { functionPicker: m } = useMessages();
    const [file, setFile] = useState(current?.library ?? null);
    useEffect(() => void (file === null ? loadScripts() : loadFunctions(file)), [file, loadScripts, loadFunctions]);

    const [usual = null] = PASSES[location];
    const pick = (functionName: string) => {
        if (file !== null && functionName.trim()) onPick({ library: file, functionName: functionName.trim(), ...(!current && { passes: usual }) });
    };
    const isIn = (name: string) => current !== null && current.library === file && current.functionName === name;

    const names = scripts.status === "ready" ? scripts.value : [];
    const inOrder = [...names.filter(isLikely), ...names.filter((name) => !isLikely(name))];
    const found = functions.status === "ready" ? functions.value : [];
    return (
        <Panel kicker={m.kicker(button)} title={m.title}>
            {children}
            {file === null ? (
                <PickList
                    title={m.file}
                    search={m.findFile}
                    entries={inOrder.map((name) => ({
                        key: name,
                        name,
                        technicalName: name,
                        selected: false,
                        pick: (event) => {
                            focusAround(event);
                            setFile(name);
                        },
                    }))}
                >
                    <LoadState of={scripts} onRetry={() => void loadScripts()} />
                </PickList>
            ) : (
                <>
                    <div className="picked-file">
                        <span className="label">{m.file}</span>
                        <span className="technical">{file}</span>
                        <button
                            type="button"
                            className="button"
                            onClick={(event) => {
                                focusAround(event);
                                setFile(null);
                            }}
                        >
                            {m.otherFile}
                        </button>
                    </div>
                    <div className="editor" role="group" aria-label={m.functionName}>
                        <span className="label">{m.functionName}</span>
                        <LoadState of={functions} onRetry={() => void loadFunctions(file)} />
                        {functions.status === "ready" && !found.length && <p className="hint">{m.noneFound}</p>}
                        <div className="pick-list">
                            {found.map((name) => (
                                <button key={name} type="button" className="row technical" aria-pressed={isIn(name)} onClick={() => pick(name)}>
                                    {name}
                                </button>
                            ))}
                        </div>
                        <TextField name={m.typeName} value={current?.library === file ? current.functionName : ""} onChange={pick} />
                    </div>
                </>
            )}
            {current && <PassesField location={location} current={current} onPick={onPick} />}
            <DoneButton onDone={onDone} />
        </Panel>
    );
}

function PassesField({ location, current, onPick }: { location: BarLocation; current: NonNullable<Props["current"]>; onPick: Props["onPick"] }) {
    const { functionPicker: m } = useMessages();
    const { library, functionName, parameters } = current;
    const isNow = (passes: Passes | null) => parameters.join() === (passes ?? "");
    const isKnown = PASSES[location].some(isNow);
    return (
        <div className="editor" role="group" aria-label={m.passes}>
            <span className="label">{m.passes}</span>
            <div className="segments vertical">
                {!isKnown && (
                    <button type="button" aria-pressed="true">
                        {parameters.join(", ")}
                    </button>
                )}
                {PASSES[location].map((passes) => (
                    <button key={passes} type="button" aria-pressed={isNow(passes)} onClick={() => onPick({ library, functionName, passes })}>
                        {passes ? m.what[passes] : m.passesNothing}
                    </button>
                ))}
            </div>
        </div>
    );
}
