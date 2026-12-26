/**
 * The order of the buttons in a list of the bar. Measured on a real environment: only the sequence of the button counts, not
 * the one of its action, and an own button stands behind every other one with the same number. Among own ones with the same number the
 * sequence of the action decides, and where that is the same too, the order the environment returns them in. That one is only known
 * once they are stored, so new buttons need a number of their own. The app draws them as they come.
 */

/** Some of Microsoft's buttons stand behind ones with a greater number. They keep their place, right behind those. */
export function ordersOf(sequences: Array<number | null>): number[] {
    const orders: number[] = [];
    for (const sequence of sequences) {
        const last = orders.at(-1) ?? 0;
        orders.push(sequence !== null && sequence >= last ? sequence : Math.floor(last) + 0.5);
    }
    return orders;
}

/** Where Dataverse puts a button with this number among the others. */
export function placeFor(sequence: number, others: Array<number | null>): number {
    const next = ordersOf(others).findIndex((order) => order > sequence);
    return next < 0 ? others.length : next;
}

/** Puts elements among others that stand already, one after the other. One without a number goes to the end. */
export function sortedIn<T extends { sequence: number | null }>(others: T[], added: T[]): T[] {
    const all = [...others];
    for (const each of added)
        all.splice(
            placeFor(
                each.sequence ?? Infinity,
                all.map(({ sequence }) => sequence),
            ),
            0,
            each,
        );
    return all;
}

/** Puts modern commands among the buttons of the ribbon. Each stands before the one with the same number, as was measured in the real app. */
export function withModern<T extends { sequence: number | null; modern?: unknown }>(ofRibbon: T[], modern: T[]): T[] {
    const all = [...ofRibbon];
    for (const each of modern) {
        const orders = ordersOf(all.map(({ sequence }) => sequence));
        const own = each.sequence ?? 0;
        const next = orders.findIndex((order, index) => order > own || (order === own && !all[index]?.modern));
        all.splice(next < 0 ? all.length : next, 0, each);
    }
    return all;
}

/** The distance between own buttons, wherever there is room for it. */
const STEP = 10;

/**
 * Numbers for own buttons that stand next to each other. Only the new one gets another number, unless its neighbours leave it none.
 * @param run The numbers they have now.
 * @param index The new one.
 * @param from The first number that is free.
 * @param to The first one behind it that is not, or Infinity.
 * @returns Null when there is not enough room.
 */
export function numbersFor(run: Array<number | null>, index: number, from: number, to: number): number[] | null {
    const known = run.flatMap((sequence, each) => (sequence === null && each !== index ? [] : [sequence ?? 0]));
    if (known.length === run.length) {
        const low = index > 0 ? (known[index - 1] ?? 0) + 1 : from;
        const high = (known[index + 1] ?? to) - 1;
        const number = high === Infinity ? low + STEP - 1 : Math.floor((low + high) / 2);
        if (low <= high) return known.map((sequence, each) => (each === index ? number : sequence));
    }
    if (to - from < run.length) return null;
    const step = Math.min(STEP, Math.floor((to - from) / (run.length + 1)));
    return run.map((_, each) => (step ? from + step * (each + 1) : from + each));
}
