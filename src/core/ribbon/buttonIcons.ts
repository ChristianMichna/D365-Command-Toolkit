/** Gives any button of a bar another icon, whoever it belongs to. */
import { setImage } from "./editing";
import { hiddenPlaces } from "./hiding";
import type { OwnRibbon } from "./ownRibbon";
import { restyle, withoutRestyling, type IconOwner } from "./restyling";
import type { Surroundings } from "./surroundings";

/** @param image Null for none; a button of Microsoft then has its own one again. */
export function withIcon(
    draft: OwnRibbon,
    published: OwnRibbon,
    owner: IconOwner,
    image: string | null,
    prefix: string,
    surroundings: Surroundings | null,
): OwnRibbon {
    const { id, action } = owner;
    if (action !== null) return setImage(draft, { id, action }, image);
    if (image === null) return withoutRestyling(draft, id);
    // Written once more, a hidden button would come back.
    return hiddenPlaces(draft).has(id) ? draft : restyle(draft, published, owner, image, prefix, surroundings);
}
