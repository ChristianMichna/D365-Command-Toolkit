/** What an AI proposes: what it is for, what would become of the buttons and the bar, and the choice what goes into the draft. */
import { useEffect, useMemo, useState } from "react";
import type { ProposalState, Review } from "../../app/proposalStore";
import type { RibbonState } from "../../app/ribbonStore";
import { barWith } from "../../core/agent/shownBar";
import { carryOut, carryOutWhatWorks, type ReadyPlan } from "../../core/agent/checkPlan";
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

/** The changes of a plan in the words of the user, under the button they are about. */
function describe(plan: ReadyPlan, m: Messages): Array<{ title: string; changes: Array<{ place: number; facts: string[] }> }> {
    const { steps } = carryOut(plan);
    const all = steps.flatMap(({ change, ribbon }, index) =>
        groupChanges(steps[index - 1]?.ribbon ?? plan.base.ribbon, ribbon).map((group) => ({ place: change, ...groupText(group, m) })),
    );
    const titles = [...new Set(all.map(({ title }) => title))];
    return titles.map((title) => {
        const about = all.filter((each) => each.title === title);
        const places = [...new Set(about.map(({ place }) => place))];
        return { title, changes: places.map((place) => ({ place, facts: about.flatMap((each) => (each.place === place ? each.facts : [])) })) };
    });
}

interface ContentProps {
    state: RibbonState;
    plan: ReadyPlan;
    unwanted: ReadonlySet<number>;
}

/** The changed buttons and the bar before and after. */
function Outcome({ state, plan, unwanted }: ContentProps) {
    const m = useMessages();
    const { base, changes, table } = plan;
    const { location } = base;
    const [selection, setSelection] = useState<Selection | null>(null);
    const [situation] = situationsAt(location);
    const { ribbon, bar } = useMemo(
        () =>
            carryOutWhatWorks(
                plan,
                [...changes.keys()].filter((place) => !unwanted.has(place)),
            ),
        [plan, changes, unwanted],
    );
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
    const groups = useMemo(() => (ready ? describe(ready, m) : []), [ready, m]);
    const wanted = useMemo(() => ready && [...ready.changes.keys()].filter((place) => !unwanted.has(place)), [ready, unwanted]);
    const result = useMemo(() => ready && wanted && carryOutWhatWorks(ready, wanted), [ready, wanted]);
    const places = groups.flatMap(({ changes }) => changes.map(({ place }) => place));
    const isBlocked = (place: number) => result?.blocked.includes(place) ?? false;
    const isTaken = (place: number) => !unwanted.has(place) && !isBlocked(place);
    const taken = new Set(places.filter(isTaken)).size;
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
                    (isXmlShown && result ? (
                        <div className="panel diff-panel">
                            <RibbonDiff before={ready.base.ribbon} after={result.ribbon} names={{ before: m.proposal.now, after: m.proposal.then }} />
                        </div>
                    ) : (
                        <Outcome state={state} plan={ready} unwanted={unwanted} />
                    ))}
            </div>
            <aside className="panel details proposed" tabIndex={-1} aria-label={m.proposal.pick}>
                {ready && (
                    <>
                        <div>
                            <span className="kicker">{m.proposal.pick}</span>
                            <h2>{m.changes.count(new Set(places).size)}</h2>
                        </div>
                        {groups.map(({ title, changes }) => (
                            <fieldset key={title}>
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
                    <button type="button" className="button" disabled={isTaking} onClick={() => void proposals.discard().then(onLeave)}>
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
