/** What an AI proposes: what it is for, what would become of the buttons and the bar, and the choice what goes into the draft. */
import { useEffect, useMemo, useState } from "react";
import type { ProposalState, Review } from "../../app/proposalStore";
import type { RibbonState } from "../../app/ribbonStore";
import { barWith, missingIn } from "../../core/agent/shownBar";
import { carryOut, choose, type Choice, type PlanResult, type ReadyPlan } from "../../core/agent/checkPlan";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { ownButtons } from "../../core/ribbon/ownButtons";
import { ownChains } from "../../core/ribbon/ownChains";
import { previewBar, type Situation } from "../../core/ribbon/preview";
import { groupText } from "../changeText";
import { useMessages, type Messages } from "../i18n";
import { chainStates, columnsIn, screensAt, type Selection } from "../workspace";
import { BarStrip } from "./BarStrip";
import { ChainBoard, type Mark } from "./ChainBoard";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { Splitter } from "./Splitter";
import { situationsAt } from "./PreviewDock";
import { RibbonDiff } from "./RibbonDiff";
import { tableText } from "../ribbonText";

const NONE: ReadonlySet<string> = new Set();

/** What each change of a plan does to which button. */
function effects(plan: ReadyPlan, { steps, newButtons }: PlanResult, m: Messages) {
    // The id of a new button may be another one without the rest of the plan, its name in the plan is not.
    const names = new Map(Object.entries(newButtons).map(([name, id]) => [id, `new ${name}`]));
    return steps.flatMap(({ change, ribbon }, index) =>
        groupChanges(steps[index - 1]?.ribbon ?? plan.base.ribbon, ribbon).map((group) => {
            const { title, facts } = groupText(group, m);
            return { place: change, key: group.button ? (names.get(group.button.id) ?? group.button.id) : title, title, facts };
        }),
    );
}

interface About {
    key: string;
    title: string;
    changes: Array<{ place: number; facts: string[] }>;
}

/** The changes in the words of the user, under the buttons they are about. One that comes along may do something else than it would with all others. */
function describe(plan: ReadyPlan, { result, taken }: Choice, m: Messages): About[] {
    const now = effects(plan, result, m);
    const others = effects(plan, carryOut(plan), m).filter(({ place }) => !taken.includes(place));
    const all = [...now, ...others].sort((a, b) => a.place - b.place);
    return [...new Set(all.map(({ key }) => key))].map((key) => {
        const about = all.filter((effect) => effect.key === key);
        const places = [...new Set(about.map(({ place }) => place))];
        const factsOf = (place: number) => [...new Set(about.flatMap((effect) => (effect.place === place ? effect.facts : [])))];
        const title = (now.filter((effect) => effect.key === key).at(-1) ?? about.at(-1))?.title ?? key;
        return { key, title, changes: places.map((place) => ({ place, facts: factsOf(place) })) };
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
    const { loadPicturesOf, loadColumns, columns } = state;
    const situation: Situation = { ...situationsAt(location)[0], screens: screensAt(state, location) };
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
    const needsColumns = columns.status === "idle" && chains.some(({ chain }) => chain.conditions.some(({ checks }) => columnsIn(checks).length));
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
                    removal={null}
                    canEdit={false}
                    offers={[]}
                    onTake={() => {}}
                    onAddEntry={() => {}}
                    onTakeIn={() => {}}
                    hidden={NONE}
                    canHide={() => false}
                    onHide={() => {}}
                    onShowAgain={() => {}}
                    canTry={false}
                />
            )}
            <section className="panel before-after">
                {bar ? (
                    <>
                        <h2>{m.proposal.now}</h2>
                        <BarStrip
                            buttons={before}
                            isAtTop={location === "top"}
                            name={m.proposal.now}
                            markOf={(id) => (shown.has(id) ? (own.has(id) ? "own" : undefined) : "gone")}
                        />
                        <h2>{m.proposal.then}</h2>
                        <BarStrip
                            buttons={after}
                            isAtTop={location === "top"}
                            name={m.proposal.then}
                            markOf={(id) => (marks.get(id) === "new" ? "new" : own.has(id) ? "own" : undefined)}
                        />
                        {missingIn(base, ribbon).length > 0 && <p className="notice">{m.proposal.gaps}</p>}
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
    const choice = useMemo(() => ready && choose(ready, unwanted), [ready, unwanted]);
    const groups = useMemo(() => (ready && choice ? describe(ready, choice, m) : []), [ready, choice, m]);
    /** Why a change the user wants does not come along. */
    const missesOut = (place: number) => (choice?.blocked.includes(place) ? m.proposal.blocked : choice?.idle.includes(place) ? m.proposal.idle : null);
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
                    {ready ? tableText(ready.table, m) : proposal.table}, {m.places[proposal.location].name}, {m.history.when(proposal.proposedAt)}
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
            <Splitter panel="changes" />
            <div className="center" tabIndex={-1}>
                <LoadState of={plan} what={m.proposal.failed} onRetry={() => void proposals.look(proposal)} />
                {ready &&
                    choice &&
                    (isXmlShown ? (
                        <div className="panel diff-panel">
                            <RibbonDiff before={ready.base.ribbon} after={choice.result.ribbon} names={{ before: m.proposal.now, after: m.proposal.then }} />
                        </div>
                    ) : (
                        <Outcome state={state} plan={ready} result={choice.result} />
                    ))}
            </div>
            <Splitter panel="details" />
            <aside className="panel details proposed" tabIndex={-1} aria-label={m.proposal.pick}>
                {choice && (
                    <>
                        <div>
                            <span className="kicker">{m.proposal.pick}</span>
                            <h2>{m.changes.count(choice.offered.length)}</h2>
                        </div>
                        {groups.map(({ key, title, changes }) => (
                            <fieldset key={key}>
                                <legend>{title}</legend>
                                {changes.map(({ place, facts }) => (
                                    <label key={place}>
                                        <input
                                            type="checkbox"
                                            checked={choice.taken.includes(place)}
                                            disabled={missesOut(place) !== null || isTaking}
                                            onChange={() => proposals.toggle(place)}
                                        />
                                        <span className="row-text wrap">
                                            {facts.map((fact) => (
                                                <span key={fact}>{fact}</span>
                                            ))}
                                            {missesOut(place) && <span className="secondary">{missesOut(place)}</span>}
                                        </span>
                                    </label>
                                ))}
                            </fieldset>
                        ))}
                    </>
                )}
                <span className="space" />
                <div className="decide">
                    {choice && (
                        <>
                            <button
                                type="button"
                                className="button primary"
                                disabled={!choice.taken.length || isTaking || state.own.status !== "ready"}
                                onClick={() => void accept()}
                            >
                                {isTaking ? m.proposal.taking : m.proposal.accept(choice.taken.length)}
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
