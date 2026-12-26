import type { ClosablePanel } from "../../app/layoutStore";
import { useMessages } from "../i18n";
import { useIsClosed, useLayout } from "../layout";
import { Icon, type IconName } from "./Icon";

const ICONS: Record<ClosablePanel, { hide: IconName; show: IconName }> = {
    list: { hide: "left", show: "right" },
    details: { hide: "right", show: "left" },
    preview: { hide: "down", show: "up" },
};

/** Puts a panel away and brings it back. */
export function PanelToggle({ panel }: { panel: ClosablePanel }) {
    const { layout: m } = useMessages();
    const isClosed = useIsClosed(panel);
    const toggle = useLayout((state) => state.toggle);
    const name = `${isClosed ? m.show[panel] : m.hide[panel]} (${m.keys[panel]})`;
    return (
        <button
            type="button"
            className="button bare panel-toggle"
            data-panel={panel}
            aria-expanded={!isClosed}
            aria-label={name}
            title={name}
            onClick={() => toggle(panel)}
        >
            <Icon name={isClosed ? ICONS[panel].show : ICONS[panel].hide} />
        </button>
    );
}
