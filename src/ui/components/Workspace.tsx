/** One place of a table: the list, the chains, the details and the preview. */
import { useMemo, useState } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import { conditionKey } from "../../core/ribbon/conditions";
import { otherChanges, ownChains } from "../../core/ribbon/ownChains";
import { ownButtons } from "../../core/ribbon/ownButtons";
import { previewBar, type Situation } from "../../core/ribbon/preview";
import type { Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { chainStates, conditionStates, withAnswer, type Selection } from "../workspace";
import { ChainBoard } from "./ChainBoard";
import { ConditionDetails, OtherButtonDetails, OwnButtonDetails } from "./Details";
import { LoadState } from "./LoadState";
import { PreviewDock, situationsAt } from "./PreviewDock";
import { SideList } from "./SideList";

const NONE: ReadonlySet<string> = new Set();

export function Workspace({ state, table }: { state: RibbonState; table: Table }) {
    const m = useMessages();
    const { own, bar, location } = state;
    const [situation, setSituation] = useState<Situation>(situationsAt(location)[0]);
    const [answeredNo, setAnsweredNo] = useState(NONE);
    const [picked, setPicked] = useState<Selection | null>(null);

    const ribbon = own.status === "ready" ? own.value : null;
    const appBar = bar.status === "ready" ? bar.value : null;
    const buttons = useMemo(() => ribbon && ownButtons(ribbon), [ribbon]);
    const everyChain = useMemo(() => (ribbon ? ownChains(ribbon, appBar) : []), [ribbon, appBar]);
    const changes = useMemo(() => (ribbon ? otherChanges(ribbon, everyChain) : []), [ribbon, everyChain]);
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
        if (!condition) return <OwnButtonDetails state={chain} />;
        const usedBy = chain.chain.conditions.find((each) => conditionKey(each) === selection?.condition)?.usedBy ?? [];
        return (
            <ConditionDetails
                button={chain.chain.button.label}
                state={condition}
                sharedWith={everyChain
                    .map((each) => each.button)
                    .filter((button) => usedBy.includes(button.id))
                    .map((button) => button.label)}
                onAnswer={(met) => setAnsweredNo(withAnswer(answeredNo, condition.condition, met))}
            />
        );
    };

    return (
        <main className="workspace">
            <SideList
                location={location}
                own={buttons && { buttons, chains, changes, others: preview.filter((button) => !ownIds?.has(button.control.id)) }}
                selection={selection}
                onLocation={(next) => void state.selectLocation(next)}
                onSelect={setPicked}
            />
            <div className="center">
                <LoadState of={own} onRetry={() => void state.openTable(table, location)} />
                {ribbon && <ChainBoard chains={chains} barLoading={barLoading} selection={selection} onSelect={setPicked} />}
                <PreviewDock
                    loading={bar}
                    buttons={preview}
                    ownIds={ownIds}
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
