/** The own buttons as chains: button, conditions, click. Only the selected chain is open, the others say the one thing that matters. */
import { useState } from "react";
import { conditionKey } from "../../core/ribbon/conditions";
import type { Action } from "../../core/ribbon/ownChains";
import { conditionText, reasonText, shortFunction } from "../conditionText";
import { useMessages, type Messages } from "../i18n";
import type { ChainState, ConditionState, Selection } from "../workspace";
import { Icon } from "./Icon";

const TYPES = ["display", "enable"] as const;

function statusText(status: ChainState["status"], m: Messages["chain"]): string {
    return { visible: m.visible, hidden: m.hidden, missing: m.notInBar, loading: m.barLoading }[status];
}

function actionText(action: Action): { title: string; hint: string } {
    if (action.kind === "javascript") return { title: shortFunction(action.functionName), hint: action.library };
    if (action.kind === "url") return { title: action.address, hint: "URL" };
    return { title: action.name, hint: "" };
}

const Connector = ({ broken }: { broken: boolean }) => <span className={broken ? "connector broken" : "connector"} aria-hidden="true" />;

function ConditionButton({ state, selected, onSelect }: { state: ConditionState; selected: boolean; onSelect: () => void }) {
    const m = useMessages();
    const { text, kind } = conditionText(state.condition, m);
    return (
        <button type="button" className={`condition ${state.answer}`} aria-pressed={selected} title={text} onClick={onSelect}>
            <Icon name={state.answer === "no" ? "close" : "check"} />
            <span className="row-text">
                <span>{text}</span>
                <span className="secondary">{state.assumed ? `${kind}, ${m.checks.assumed}` : kind}</span>
            </span>
        </button>
    );
}

function Conditions({
    chain,
    open,
    selection,
    onSelect,
}: {
    chain: ChainState;
    open: boolean;
    selection: Selection | null;
    onSelect: (selection: Selection) => void;
}) {
    const m = useMessages();
    const { conditions, visibility } = chain;
    const id = chain.chain.button.id;
    const met = conditions.filter((each) => each.answer !== "no").length;
    if (!open || !conditions.length) {
        const brief = !visibility.visible ? reasonText(visibility.reason, m) : conditions.length ? m.chain.allMet : m.chain.noConditions;
        return (
            <button type="button" className="card brief" aria-label={`${m.chain.appearsWhen}: ${brief}`} onClick={() => onSelect({ button: id })}>
                <span>{brief}</span>
            </button>
        );
    }
    return (
        <div className="card conditions" role="group" aria-label={m.chain.appearsWhen}>
            <span className={met < conditions.length ? "count unmet" : "count"}>{m.chain.met(met, conditions.length)}</span>
            {TYPES.map((type) => {
                const ofType = conditions.filter((each) => each.condition.type === type);
                const { title, term } = m.conditionGroups[type];
                return (
                    ofType.length > 0 && (
                        <div key={type} className="condition-group" role="group" aria-label={title}>
                            <span className="secondary">
                                <strong>{title}</strong> {term}
                            </span>
                            {ofType.map((state) => {
                                const key = conditionKey(state.condition);
                                return (
                                    <ConditionButton
                                        key={key}
                                        state={state}
                                        selected={selection?.condition === key}
                                        onSelect={() => onSelect({ button: id, condition: key })}
                                    />
                                );
                            })}
                        </div>
                    )
                );
            })}
            {!visibility.visible && visibility.reason.kind === "ignoresSelection" && <p className="notice">{reasonText(visibility.reason, m)}</p>}
        </div>
    );
}

function ActionCard({ chain }: { chain: ChainState["chain"] }) {
    const m = useMessages().chain;
    const actions = chain.foreignCommand ? [{ title: m.foreignCommand, hint: chain.button.command ?? "" }] : chain.actions.map(actionText);
    return (
        <div className="card action">
            {(actions.length ? actions : [{ title: m.noAction, hint: "" }]).map(({ title, hint }, index) => (
                <span key={index} className="card-head">
                    <span className="badge">
                        <Icon name="bolt" size={17} />
                    </span>
                    <span className="row-text">
                        <span title={title}>{title}</span>
                        <span className="secondary" title={hint}>
                            {hint}
                        </span>
                    </span>
                </span>
            ))}
        </div>
    );
}

export function ChainBoard({ chains, selection, onSelect }: { chains: ChainState[]; selection: Selection | null; onSelect: (selection: Selection) => void }) {
    const m = useMessages();
    const [onlySelected, setOnlySelected] = useState(false);
    const selected = chains.filter((each) => each.chain.button.id === selection?.button);
    const shown = onlySelected && selected.length ? selected : chains;
    if (!chains.length) return <p className="hint board-empty">{m.chain.empty}</p>;
    return (
        <div className="board">
            <button type="button" className="button toggle" aria-pressed={onlySelected} onClick={() => setOnlySelected(!onlySelected)}>
                <Icon name="focus" size={16} />
                {m.chain.onlySelected}
            </button>
            <div className="chains">
                <div className="chain-heads" aria-hidden="true">
                    <span>{m.chain.button}</span>
                    <span>{m.chain.appearsWhen}</span>
                    <span>{m.chain.onClick}</span>
                </div>
                {shown.map((each) => {
                    const { button } = each.chain;
                    const open = button.id === selection?.button;
                    const off = each.status === "hidden" || each.status === "missing";
                    return (
                        <article key={button.id} className="chain" aria-label={button.label}>
                            <button
                                type="button"
                                className={`card ${each.status}`}
                                aria-pressed={open && !selection.condition}
                                onClick={() => onSelect({ button: button.id })}
                            >
                                <span className="card-head">
                                    <span className="badge">
                                        <Icon name="button" size={17} />
                                    </span>
                                    <span className="row-text wrap">{button.label}</span>
                                </span>
                                <span className={`pill ${each.status}`}>{statusText(each.status, m.chain)}</span>
                            </button>
                            <Connector broken={false} />
                            <Conditions chain={each} open={open} selection={selection} onSelect={onSelect} />
                            <Connector broken={off} />
                            <ActionCard chain={each.chain} />
                        </article>
                    );
                })}
            </div>
        </div>
    );
}
