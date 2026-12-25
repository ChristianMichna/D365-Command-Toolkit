import { useSyncExternalStore } from "react";

/** Below this the list, a chain and the details do not fit side by side. app.css has the same limit. */
const NARROW = "(width < 1240px)";

const subscribe = (onChange: () => void) => {
    const query = matchMedia(NARROW);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
};

export const useIsNarrow = () => useSyncExternalStore(subscribe, () => matchMedia(NARROW).matches);
