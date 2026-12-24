/** The own buttons as chains: button, conditions, click. Only the selected chain is open, the others say the one thing that matters. */
import { useState } from "react";
import { conditionKey, type Condition } from "../../core/ribbon/conditions";
import type { Offer } from "../../core/ribbon/offers";
import type { Action } from "../../core/ribbon/ownChains";
import { conditionText, reasonText, shortFunction } from "../ribbonText";
import { useMessages, type Messages } from "../i18n";
import { canCall, hasOwnCommand, type ChainState, type ConditionState, type Selection } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
import { OfferButton } from "./ConditionPicker";
import { Icon } from "./Icon";

const TYPES = ["display", "enable"] as const;

function statusText({ status, chain }: ChainState, barLoading: boolean, m: Messages["chain"]): string {
    const menu = chain.menus.at(-1);
    if (status === "visible" && menu) return m.inMenu(menu.label);
    return { visible: m.visible, hidden: m.hidden, missing: m.notInBar, unknown: barLoading ? m.barLoading : m.unknown }[status];
}

function actionText(action: Action, m: Messages["details"]): { title: string; hint: string } {
    if (action.kind === "javascript") return { title: shortFunction(action.functionName), hint: action.library };
    if (action.kind === "url") return { title: action.address, hint: m.address };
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

/** What a closed chain says about its conditions. */
function briefText({ chain, status, visibility, conditions }: ChainState, barLoading: boolean, m: Messages): string {
    if (status === "missing") return m.chain.notInBarBrief;
    if (status === "unknown") return barLoading ? m.chain.needsBar : m.chain.needsUnknown;
    if (!visibility.visible) return reasonText(visibility.reason, m);
    if (conditions.length) return m.chain.allMet;
    // The app hides a button without conditions as soon as a row is selected.
    return chain.button.location === "form" ? m.chain.noConditions : m.chain.onlyWithoutSelection;
}

function Conditions({
    chain,
    barLoading,
    open,
    selection,
    onSelect,
    canEdit,
    offers,
    onTake,
}: {
    chain: ChainState;
    barLoading: boolean;
    open: boolean;
} & Pick<Props, "selection" | "onSelect" | "canEdit" | "offers" | "onTake">) {
    const m = useMessages();
    const { conditions, visibility } = chain;
    const id = chain.chain.button.id;
    const met = conditions.filter((each) => each.answer !== "no").length;
    const canTake = canEdit && hasOwnCommand(chain.chain);
    if (!open || (!conditions.length && !canTake)) {
        const brief = briefText(chain, barLoading, m);
        return (
            <button type="button" className="card brief" aria-label={`${m.chain.appearsWhen}: ${brief}`} onClick={() => onSelect({ button: id })}>
                <span>{brief}</span>
            </button>
        );
    }
    return (
        <div className="card conditions" role="group" aria-label={m.chain.appearsWhen}>
            {!conditions.length && <strong>{briefText(chain, barLoading, m)}</strong>}
            {TYPES.filter((type) => conditions.some((each) => each.condition.type === type)).map((type, index) => {
                const ofType = conditions.filter((each) => each.condition.type === type);
                const { title, term } = m.conditionGroups[type];
                return (
                    <div key={type} className="condition-group" role="group" aria-label={title}>
                        <span className="group-head secondary">
                            <span>
                                <strong>{title}</strong> {term}
                            </span>
                            {index === 0 && chain.status !== "unknown" && (
                                <span className={met < conditions.length ? "count unmet" : "count"}>{m.chain.met(met, conditions.length)}</span>
                            )}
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
                );
            })}
            {!visibility.visible && visibility.reason.kind !== "condition" && chain.status === "hidden" && (
                <p className="notice">{reasonText(visibility.reason, m)}</p>
            )}
            {canTake && (
                <>
                    {/* The usual ones are one click away. */}
                    {!conditions.length &&
                        offers
                            .slice(0, 2)
                            .map((offer) => <OfferButton key={conditionKey(offer.condition)} offer={offer} onTake={() => onTake(offer.condition)} />)}
                    <button
                        type="button"
                        className="button dashed"
                        aria-pressed={selection?.choosing === "condition"}
                        onClick={() => onSelect({ button: id, choosing: "condition" })}
                    >
                        <Icon name="plus" />
                        {m.chain.takeCondition}
                    </button>
                </>
            )}
        </div>
    );
}

function ActionCard({
    chain,
    open,
    choosing,
    onChoose,
}: {
    chain: ChainState["chain"];
    open: boolean;
    choosing: boolean;
    /** Null when the user cannot choose what a click does. */
    onChoose: (() => void) | null;
}) {
    const { chain: m, details } = useMessages();
    const { menu, command } = chain.button;
    const actions = chain.foreignCommand ? [{ title: m.foreignCommand, hint: command ?? "" }] : chain.actions.map((action) => actionText(action, details));
    if (menu) actions.push({ title: m.opensMenu, hint: menu.join(", ") });
    const nothing = open && onChoose ? { title: m.whatHappens, hint: m.pickFunction } : { title: m.noAction, hint: "" };
    const content = (
        <>
            {(actions.length ? actions : [nothing]).map(({ title, hint }, index) => (
                <span key={index} className="card-head">
                    <span className="badge">
                        <Icon name="bolt" size={17} />
                    </span>
                    <span className={open && !actions.length ? "row-text wrap" : "row-text"}>
                        <span title={title}>{title}</span>
                        <span className="secondary" title={hint}>
                            {hint}
                        </span>
                    </span>
                </span>
            ))}
        </>
    );
    if (!onChoose) return <div className="card action">{content}</div>;
    return (
        <button type="button" className={open && !actions.length ? "card action dashed" : "card action"} aria-pressed={choosing} onClick={onChoose}>
            {content}
        </button>
    );
}

interface Props {
    chains: ChainState[];
    barLoading: boolean;
    selection: Selection | null;
    onSelect: (selection: Selection) => void;
    /** Null when there is nothing to undo. */
    onUndo: (() => void) | null;
    /** False until it is known what else needs the commands. */
    canEdit: boolean;
    /** The conditions of the other own buttons, for the selected one. */
    offers: Offer[];
    onTake: (condition: Condition) => void;
}

export function ChainBoard({ chains, barLoading, selection, onSelect, onUndo, canEdit, offers, onTake }: Props) {
    const m = useMessages();
    const [onlySelected, setOnlySelected] = useState(false);
    const selected = chains.filter((each) => each.chain.button.id === selection?.button);
    const shown = onlySelected && selected.length ? selected : chains;
    return (
        <div className="board">
            <div className="board-tools">
                <button type="button" className="button" aria-disabled={!onUndo} onClick={() => onUndo?.()}>
                    <Icon name="undo" size={16} />
                    {m.chain.undo}
                </button>
                <button type="button" className="button" aria-pressed={onlySelected} onClick={() => setOnlySelected(!onlySelected)}>
                    <Icon name="focus" size={16} />
                    {m.chain.onlySelected}
                </button>
                {selected.some(({ chain }) => canCall(chain) && !chain.actions.length) && <span className="chip">{m.chain.incomplete}</span>}
            </div>
            {!chains.length && <p className="hint">{m.chain.empty}</p>}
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
                        <article key={button.id} tabIndex={-1} className="chain" aria-label={button.label}>
                            <button
                                type="button"
                                className={`card ${each.status}`}
                                aria-pressed={open && !selection.condition && !selection.choosing}
                                onClick={() => onSelect({ button: button.id })}
                            >
                                <span className="card-head">
                                    <ButtonIcon icon={button.icon} />
                                    <span className="row-text wrap">{button.label}</span>
                                </span>
                                <span className={`pill ${each.status}`}>{statusText(each, barLoading, m.chain)}</span>
                            </button>
                            <Connector broken={false} />
                            <Conditions
                                chain={each}
                                barLoading={barLoading}
                                open={open}
                                selection={selection}
                                onSelect={onSelect}
                                canEdit={canEdit}
                                offers={offers}
                                onTake={onTake}
                            />
                            <Connector broken={off} />
                            <ActionCard
                                chain={each.chain}
                                open={open}
                                choosing={open && selection.choosing === "function"}
                                onChoose={canEdit && canCall(each.chain) ? () => onSelect({ button: button.id, choosing: "function" }) : null}
                            />
                        </article>
                    );
                })}
            </div>
        </div>
    );
}
