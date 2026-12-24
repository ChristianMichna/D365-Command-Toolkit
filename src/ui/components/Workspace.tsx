/** One place of a table: the list, the chains, the details and the preview. */
import { useMemo, useState } from "react";
import { draftOf, type RibbonState } from "../../app/ribbonStore";
import { conditionKey } from "../../core/ribbon/conditions";
import { draftBar } from "../../core/ribbon/draftBar";
import { placedButtons, replacesAnother, textsOf } from "../../core/ribbon/editing";
import { otherChanges, ownChains } from "../../core/ribbon/ownChains";
import type { OwnButton } from "../../core/ribbon/ownButtons";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { previewBar, type Situation } from "../../core/ribbon/preview";
import type { Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { chainStates, conditionStates, findingsOf, placeIn, withAnswer, type Selection } from "../workspace";
import { ButtonEditor, TEXT_ATTRIBUTES } from "./ButtonEditor";
import { ChainBoard } from "./ChainBoard";
import { ConditionDetails, OtherButtonDetails, OwnButtonDetails } from "./Details";
import { LoadState } from "./LoadState";
import { PreviewDock, situationsAt } from "./PreviewDock";
import { SideList } from "./SideList";

const NONE: ReadonlySet<string> = new Set();

export function Workspace({ state, table }: { state: RibbonState; table: Table }) {
    const m = useMessages();
    const { own, bar: published, location } = state;
    const [situation, setSituation] = useState<Situation>(situationsAt(location)[0]);
    const [answeredNo, setAnsweredNo] = useState(NONE);
    const [picked, setPicked] = useState<Selection | null>(null);

    const base = own.status === "ready" ? own.value : null;
    const ribbon = draftOf(state);
    // From here on the bar is the one the user will get.
    const bar = useMemo(
        () => (published.status === "ready" && base && ribbon ? { ...published, value: draftBar(published.value, base, ribbon) } : published),
        [published, base, ribbon],
    );
    const appBar = bar.status === "ready" ? bar.value : null;
    const everyChain = useMemo(() => (ribbon ? ownChains(ribbon, appBar) : []), [ribbon, appBar]);
    const buttons = useMemo(() => ribbon && everyChain.map((chain) => chain.button), [ribbon, everyChain]);
    const changes = useMemo(() => (ribbon ? otherChanges(ribbon, everyChain) : []), [ribbon, everyChain]);
    const findings = state.findings.status === "ready" ? state.findings.value : [];
    const assumptions = { table, situation, answeredNo };
    const chains = chainStates(
        everyChain.filter((chain) => chain.button.location === location),
        bar,
        assumptions,
    );
    const preview = useMemo(() => (appBar ? previewBar(appBar, table, situation, answeredNo) : []), [appBar, table, situation, answeredNo]);

    const barLoading = bar.status === "loading" || (bar.status === "ready" && Boolean(bar.outdated));
    const ownIds = buttons && new Set(buttons.map((button) => button.id));
    // Until the user picks something, the first own button is open.
    const first = chains[0]?.chain.button.id;
    const selection = picked ?? (first === undefined ? null : { button: first });

    const editor = (draft: OwnRibbon, button: OwnButton) => {
        const isPlaced = placedButtons(draft).some(({ id, action }) => id === button.id && action === button.action);
        return (
            <ButtonEditor
                key={button.id}
                texts={TEXT_ATTRIBUTES.map((attribute) => ({ attribute, values: textsOf(draft, button, attribute) }))}
                place={isPlaced ? placeIn(preview, button.id) : null}
                replaces={replacesAnother(draft, button)}
                onText={(text, value) => state.setText(button, text, value)}
                onMove={(place) => state.moveButton(button, place)}
                onDelete={
                    // Until the check is done, nobody knows what else needs the command of the button.
                    state.findings.status === "ready"
                        ? () => {
                              state.deleteButton(button);
                              setPicked(null);
                          }
                        : null
                }
            />
        );
    };

    const details = () => {
        const chain = chains.find((each) => each.chain.button.id === selection?.button);
        if (!chain) {
            const button = preview.find((each) => each.control.id === selection?.button);
            return (
                button && (
                    <OtherButtonDetails
                        kicker={ownIds ? m.details.otherButton : m.chain.button}
                        button={button}
                        conditions={conditionStates(button.control.conditions, assumptions)}
                    />
                )
            );
        }
        const condition = chain.conditions.find((each) => conditionKey(each.condition) === selection?.condition);
        if (!condition)
            return (
                <OwnButtonDetails state={chain} findings={findingsOf(chain.chain, findings)}>
                    {ribbon && editor(ribbon, chain.chain.button)}
                </OwnButtonDetails>
            );
        const usedBy = chain.chain.conditions.find((each) => conditionKey(each) === selection?.condition)?.usedBy ?? [];
        return (
            <ConditionDetails
                button={chain.chain.button.label}
                state={condition}
                sharedWith={everyChain.filter((each) => usedBy.includes(each.button.id)).map((each) => each.button.label)}
                onAnswer={(met) => setAnsweredNo(withAnswer(answeredNo, condition.condition, met))}
            />
        );
    };

    return (
        <main className="workspace">
            <SideList
                location={location}
                own={buttons && { buttons, chains, changes, others: preview.filter((button) => !ownIds?.has(button.control.id)) }}
                checking={state.findings.status === "loading"}
                findings={findings}
                selection={selection}
                onLocation={(next) => void state.selectLocation(next)}
                onSelect={setPicked}
            />
            <div className="center">
                <LoadState of={own} onRetry={() => void state.openTable(table, location)} />
                {state.findings.status === "failed" && (
                    <LoadState of={state.findings} what={m.findings.failed} onRetry={() => void state.openTable(table, location)} />
                )}
                {ribbon && (
                    <ChainBoard
                        chains={chains}
                        barLoading={barLoading}
                        selection={selection}
                        onSelect={setPicked}
                        onUndo={state.edits && (() => state.undo())}
                    />
                )}
                <PreviewDock
                    loading={bar}
                    buttons={preview}
                    chains={buttons && chains}
                    situation={situation}
                    selection={selection}
                    onSituation={setSituation}
                    onSelect={setPicked}
                    onRetry={() => void state.selectLocation(location)}
                />
            </div>
            {details()}
        </main>
    );
}
