/** What an AI proposes: what it is for, what would become of the buttons and the bar, and the choice what goes into the draft. */
import { useEffect, useMemo, useState } from "react";
import type { ProposalState, Review } from "../../app/proposalStore";
import type { RibbonState } from "../../app/ribbonStore";
import { barWith } from "../../core/agent/shownBar";
import { carryOut, carryOutWhatWorks, placesWithEffect, type PlanResult, type ReadyPlan } from "../../core/agent/checkPlan";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { ownButtons } from "../../core/ribbon/ownButtons";
import { ownChains } from "../../core/ribbon/ownChains";
import { previewBar } from "../../core/ribbon/preview";
import { groupText } from "../changeText";
import { useMessages, type Messages } from "../i18n";
import { asksForValue, chainStates, type Selection } from "../workspace";
import { BarStrip } from "./BarStrip";
import { ChainBoard, type Mark } from "./ChainBoard";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { situationsAt } from "./PreviewDock";
import { RibbonDiff } from "./RibbonDiff";

const NONE: ReadonlySet<string> = new Set();

/** What each change of a plan does, by its place. */
function effects(plan: ReadyPlan, { steps }: PlanResult, m: Messages) {
    return steps.flatMap(({ change, ribbon }, index) =>
        groupChanges(steps[index - 1]?.ribbon ?? plan.base.ribbon, ribbon).map((group) => ({ place: change, key: group.button?.id, ...groupText(group, m) })),
    );
}

interface About {
    key: string;
    title: string;
    changes: Array<{ place: number; facts: string[] }>;
}

/** The changes in the words of the user, under the button they are about. Without the others a change may do something else than with them. */
function describe(plan: ReadyPlan, result: PlanResult, m: Messages): About[] {
    const [all, taken] = [effects(plan, carryOut(plan), m), effects(plan, result, m)];
    const factsOf = (place: number, key: string) => {
        const [now, before] = [taken, all].map((each) => each.filter((effect) => effect.place === place && (effect.key ?? effect.title) === key));
        return (now?.length ? now : (before ?? [])).flatMap(({ facts }) => facts);
    };
    return [...new Map(all.map(({ key, title }) => [key ?? title, title]))].map(([key, title]) => {
        const places = new Set(all.flatMap((each) => ((each.key ?? each.title) === key ? [each.place] : [])));
        return { key, title, changes: [...places].map((place) => ({ place, facts: factsOf(place, key) })) };
    });
}

interface ContentProps {
    state: RibbonState;
    plan: ReadyPlan;
    result: PlanResult;
}

/** The changed buttons and the bar before and after. */
function Outcome({ state, plan, result: { ribbon, bar } }: ContentProps) {
    const m = useMessages();
    const { base, table } = plan;
    const { location } = base;
    const [selection, setSelection] = useState<Selection | null>(null);
    const [situation] = situationsAt(location);
    const { loadPicturesOf, loadColumns, columns } = state;
    useEffect(() => void loadPicturesOf(ribbon), [loadPicturesOf, ribbon, state.bar.status]);

    const marks = useMemo(() => {
        const old = new Set(ownButtons(base.ribbon).map(({ id }) => id));
        const touched = groupChanges(base.ribbon, ribbon).flatMap(({ button, facts }) => [button, ...facts.map((fact) => fact.button)]);
        return new Map(touched.flatMap((button): Array<[string, Mark]> => (button ? [[button.id, old.has(button.id) ? "changed" : "new"]] : [])));
    }, [base, ribbon]);
    const assumptions = { table, situation, answeredNo: NONE };
    const chains = chainStates(
        ownChains(ribbon, bar).filter(({ button }) => button.location === location),
        bar ? { status: "ready", value: bar } : { status: "idle" },
        assumptions,
    ).filter(({ chain }) => marks.has(chain.button.id));
    const needsColumns = columns.status === "idle" && chains.some(({ chain }) => chain.conditions.some(({ checks }) => asksForValue(checks)));
    useEffect(() => {
        if (needsColumns) void loadColumns();
    }, [needsColumns, loadColumns]);

    const buttonsNow = barWith(base, base.ribbon);
    const before = buttonsNow ? previewBar(buttonsNow, table, situation, NONE) : [];
    const after = bar ? previewBar(bar, table, situation, NONE) : [];
    const shown = new Set(after.flatMap(({ control, visibility }) => (visibility.visible ? [control.id] : [])));
    const own = new Set(ownButtons(ribbon).map(({ id }) => id));
    const first = chains[0]?.chain.button.id;
    return (
        <>
            {chains.length > 0 && (
                <ChainBoard
                    chains={chains}
                    marks={marks}
                    isReadOnly
                    openMenu={null}
                    barLoading={false}
                    selection={chains.some(({ chain }) => chain.button.id === selection?.button) || first === undefined ? selection : { button: first }}
                    onSelect={setSelection}
                    onUndo={null}
                    canEdit={false}
                    offers={[]}
                    onTake={() => {}}
                    onAddEntry={() => {}}
                    onTakeIn={() => {}}
                    hidden={NONE}
                    onHide={() => {}}
                    onShowAgain={() => {}}
                />
            )}
            <section className="panel before-after">
                {bar ? (
                    <>
                        <h2>{m.proposal.now}</h2>
                        <BarStrip buttons={before} name={m.proposal.now} markOf={(id) => (shown.has(id) ? (own.has(id) ? "own" : undefined) : "gone")} />
                        <h2>{m.proposal.then}</h2>
                        <BarStrip buttons={after} name={m.proposal.then} markOf={(id) => (marks.get(id) === "new" ? "new" : own.has(id) ? "own" : undefined)} />
                    </>
                ) : (
                    <p className="notice">{m.proposal.noBar}</p>
                )}
            </section>
        </>
    );
}

interface Props {
    state: RibbonState;
    review: Review;
    proposals: ProposalState;
    /** After the changes have gone into the draft, or when the user wants to decide later. */
    onLeave: () => void;
}

export function ProposalView({ state, review, proposals, onLeave }: Props) {
    const m = useMessages();
    const { proposal, plan, unwanted, isTaking } = review;
    const [isXmlShown, setIsXmlShown] = useState(false);
    const ready = plan.status === "ready" ? plan.value : null;
    const places = useMemo(() => (ready ? placesWithEffect(ready) : []), [ready]);
    const result = useMemo(() => {
        const wanted = places.filter((place) => !unwanted.has(place));
        return ready && carryOutWhatWorks(ready, wanted);
    }, [ready, places, unwanted]);
    const groups = useMemo(() => (ready && result ? describe(ready, result, m) : []), [ready, result, m]);
    const isBlocked = (place: number) => result?.blocked.includes(place) ?? false;
    const isTaken = (place: number) => !unwanted.has(place) && !isBlocked(place);
    const taken = places.filter(isTaken).length;
    const draftChanges = ready ? groupChanges(ready.base.published, ready.base.ribbon).length : 0;
    const accept = async () => {
        if (await proposals.accept()) onLeave();
    };
    return (
        <main className="workspace">
            <section className="panel side proposal" aria-label={m.proposal.title}>
                <h1>
                    <Icon name="bot" size={18} />
                    {m.proposal.title}
                </h1>
                <p className="summary">{proposal.summary}</p>
                <p className="hint">
                    {ready?.table.displayName ?? proposal.table}, {m.places[proposal.location].name}, {m.history.when(proposal.proposedAt)}
                </p>
                {ready && (
                    <div>
                        <h2>{m.proposal.buildsOn}</h2>
                        <ul className="plain">
                            <li>{m.proposal.environment}</li>
                            {draftChanges > 0 && <li>{m.proposal.draft(draftChanges)}</li>}
                        </ul>
                    </div>
                )}
                <p className="hint">{m.proposal.outdates}</p>
                <span className="space" />
                <p className="safe">
                    <Icon name="check" />
                    {m.proposal.safety}
                </p>
            </section>
            <div className="center" tabIndex={-1}>
                <LoadState of={plan} what={m.proposal.failed} onRetry={() => void proposals.look(proposal)} />
                {ready &&
                    result &&
                    (isXmlShown ? (
                        <div className="panel diff-panel">
                            <RibbonDiff before={ready.base.ribbon} after={result.ribbon} names={{ before: m.proposal.now, after: m.proposal.then }} />
                        </div>
                    ) : (
                        <Outcome state={state} plan={ready} result={result} />
                    ))}
            </div>
            <aside className="panel details proposed" tabIndex={-1} aria-label={m.proposal.pick}>
                {ready && (
                    <>
                        <div>
                            <span className="kicker">{m.proposal.pick}</span>
                            <h2>{m.changes.count(places.length)}</h2>
                        </div>
                        {groups.map(({ key, title, changes }) => (
                            <fieldset key={key}>
                                <legend>{title}</legend>
                                {changes.map(({ place, facts }) => (
                                    <label key={place}>
                                        <input
                                            type="checkbox"
                                            checked={isTaken(place)}
                                            disabled={isBlocked(place) || isTaking}
                                            onChange={() => proposals.toggle(place)}
                                        />
                                        <span className="row-text wrap">
                                            {facts.map((fact) => (
                                                <span key={fact}>{fact}</span>
                                            ))}
                                            {isBlocked(place) && <span className="secondary">{m.proposal.blocked}</span>}
                                        </span>
                                    </label>
                                ))}
                            </fieldset>
                        ))}
                    </>
                )}
                <span className="space" />
                <div className="decide">
                    {ready && (
                        <>
                            <button
                                type="button"
                                className="button primary"
                                disabled={!taken || isTaking || state.own.status !== "ready"}
                                onClick={() => void accept()}
                            >
                                {isTaking ? m.proposal.taking : m.proposal.accept(taken)}
                            </button>
                            <button type="button" className="button" aria-pressed={isXmlShown} onClick={() => setIsXmlShown(!isXmlShown)}>
                                {m.proposal.compare}
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        className="button"
                        disabled={isTaking}
                        onClick={() => {
                            proposals.discard();
                            onLeave();
                        }}
                    >
                        {m.proposal.discard}
                    </button>
                    <button type="button" className="button" onClick={onLeave}>
                        {m.proposal.later}
                    </button>
                    <p className="hint">{m.proposal.acceptHint}</p>
                </div>
            </aside>
        </main>
    );
}
