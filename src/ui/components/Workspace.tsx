/** One place of a table: the list, the chains, the details and the preview. */
import { useMemo, useState } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import { conditionKey } from "../../core/ribbon/conditions";
import { ownChains } from "../../core/ribbon/ownChains";
import { ownButtons, type OwnButton } from "../../core/ribbon/ownButtons";
import { previewBar, type Situation } from "../../core/ribbon/preview";
import type { Table } from "../../core/solutions";
import { chainStates, conditionStates, withAnswer, type Selection } from "../workspace";
import { ChainBoard } from "./ChainBoard";
import { ConditionDetails, OtherButtonDetails, OwnButtonDetails } from "./Details";
import { LoadState } from "./LoadState";
import { PreviewDock, situationsAt } from "./PreviewDock";
import { SideList } from "./SideList";

const NONE: ReadonlySet<string> = new Set();

export function Workspace({ state, table }: { state: RibbonState; table: Table }) {
    const { own, bar, location } = state;
    const [situation, setSituation] = useState<Situation>(situationsAt(location)[0]);
    const [answeredNo, setAnsweredNo] = useState(NONE);
    const [picked, setPicked] = useState<Selection | null>(null);

    const ribbon = own.status === "ready" ? own.value : null;
    const appBar = bar.status === "ready" ? bar.value : null;
    const buttons = useMemo((): OwnButton[] => (ribbon ? ownButtons(ribbon) : []), [ribbon]);
    const everyChain = useMemo(() => (ribbon ? ownChains(ribbon, appBar) : []), [ribbon, appBar]);
    const assumptions = { table, situation, answeredNo };
    const chains = chainStates(
        everyChain.filter((chain) => chain.button.location === location),
        appBar,
        assumptions,
    );
    const preview = useMemo(() => (appBar ? previewBar(appBar, table, situation, answeredNo) : []), [appBar, table, situation, answeredNo]);

    const ownIds = new Set(buttons.map((button) => button.id));
    // Until the user picks something, the first own button is open.
    const first = chains[0]?.chain.button.id;
    const selection = picked ?? (first === undefined ? null : { button: first });

    const details = () => {
        const chain = chains.find((each) => each.chain.button.id === selection?.button);
        if (!chain) {
            const button = preview.find((each) => each.control.id === selection?.button);
            return button && <OtherButtonDetails button={button} conditions={conditionStates(button.control.conditions, assumptions)} />;
        }
        const condition = chain.conditions.find((each) => conditionKey(each.condition) === selection?.condition);
        if (!condition) return <OwnButtonDetails state={chain} />;
        const usedBy = chain.chain.conditions.find((each) => conditionKey(each) === selection?.condition)?.usedBy ?? [];
        return (
            <ConditionDetails
                button={chain.chain.button.label}
                state={condition}
                sharedWith={buttons.filter((button) => usedBy.includes(button.id)).map((button) => button.label)}
                onAnswer={(met) => setAnsweredNo(withAnswer(answeredNo, condition.condition, met))}
            />
        );
    };

    return (
        <main className="workspace">
            <SideList
                location={location}
                buttons={buttons}
                chains={chains}
                others={preview.filter((button) => !ownIds.has(button.control.id))}
                selection={selection}
                onLocation={(next) => void state.selectLocation(next)}
                onSelect={setPicked}
            />
            <div className="center">
                <LoadState of={own} onRetry={() => void state.openTable(table, location)} />
                {ribbon && <ChainBoard chains={chains} barLoading={bar.status === "loading"} selection={selection} onSelect={setPicked} />}
                <PreviewDock
                    loading={bar}
                    buttons={preview}
                    isOwn={(id) => ownIds.has(id)}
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
