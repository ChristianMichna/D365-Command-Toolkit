/** The bar of the app as it would be with a changed ribbon, and what is not known about it. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { everyControl, loadOriginals, type AppBar, type BarContent } from "../ribbon/appBar";
import { draftBar, lacksOriginals } from "../ribbon/draftBar";
import { coveredPlaces } from "../ribbon/hiding";
import { locationOf, sameBar, type BarLocation } from "../ribbon/location";
import { ownButtons, type OwnButton } from "../ribbon/ownButtons";
import type { OwnRibbon } from "../ribbon/ownRibbon";
import { isRestyledIn } from "../ribbon/restyling";
import type { Table } from "../solutions";

/** What the app shows of the published ribbon. */
export interface PublishedBar {
    published: OwnRibbon;
    location: BarLocation;
    bar: AppBar | null;
    /** How the buttons look that the published ribbon hides, as far as they are known. */
    originals?: BarContent;
    /** Why there is no bar, or what is missing in it. */
    barProblem: string | null;
}

/** With the buttons the published ribbon hides. A change may bring them back, and then the bar has to have them. */
export async function withHidden(client: DataverseClient, table: Table, shown: PublishedBar): Promise<PublishedBar> {
    const { bar, published, location } = shown;
    if (!bar || !lacksOriginals(bar, published)) return shown;
    try {
        return { ...shown, originals: await loadOriginals(client, table, location) };
    } catch (error) {
        return { ...shown, barProblem: `The hidden buttons are missing: ${messageOf(error)}` };
    }
}

/** The own buttons of this bar. One of Microsoft that only has another icon is none. */
export function ownIn(ribbon: OwnRibbon, location: BarLocation): OwnButton[] {
    const isRestyled = isRestyledIn(ribbon);
    return ownButtons(ribbon).filter((button) => sameBar(button.location, location) && !isRestyled(button));
}

export const barWith = ({ bar, published, originals }: PublishedBar, ribbon: OwnRibbon): AppBar | null => bar && draftBar(bar, published, ribbon, originals);

/** The places of the buttons that come back and that the bar lacks, because only the app can tell how they look. */
export function missingIn(shown: PublishedBar, ribbon: OwnRibbon): string[] {
    const { published, location } = shown;
    const bar = barWith(shown, ribbon);
    if (!bar) return [];
    const [before, now] = [coveredPlaces(published), coveredPlaces(ribbon)];
    const known = new Set([...everyControl(bar), ...bar.groups, ...ownIn(ribbon, location)].map(({ id }) => id));
    return [...before].filter((id) => !now.has(id) && !known.has(id) && sameBar(locationOf(id), location));
}

/** What is not known about the bar. */
export function gapsIn(shown: PublishedBar, ribbon: OwnRibbon): string | null {
    if (shown.barProblem !== null) return shown.barProblem;
    const missing = missingIn(shown, ribbon);
    return missing.length ? `Missing in it, because only the app knows how they look: ${missing.join(", ")}` : null;
}
