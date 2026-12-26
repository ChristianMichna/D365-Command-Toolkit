import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { addClassic, bar, details, openWindow, undo } from "../support/openWindow";

const group = (name: string) => within(screen.getByRole("group", { name }));
const inBar = (name: string) => group("Leiste").getByRole("button", { name });
const inMenu = (menu: string, name: string) => group(`Menü „${menu}“`).getByRole("button", { name });
const entries = (menu: string) =>
    group(`Menü „${menu}“`)
        .getAllByRole("button")
        .map((entry) => entry.textContent);

/** Nothing has a size here, so everything right of or below zero is the second half of a button. */
function drag(button: HTMLElement, target: HTMLElement, side: "before" | "after") {
    const at = side === "before" ? -1 : 1;
    const send = (element: HTMLElement, type: string) =>
        fireEvent(element, Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at, clientY: at }), { dataTransfer: {} }));
    send(button, "dragstart");
    // The browser only lets go where the page has said that it may.
    const isRefused = send(target, "dragover") && send(target, "dragover");
    if (!isRefused) send(target, "drop");
    send(button, "dragend");
    return !isRefused;
}

describe("dragging in the preview", () => {
    it("puts an own button beside any other one, and undo takes it back", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = bar();
        expect(drag(inBar("Drei"), inBar("Eins & <Zwei>"), "before")).toBe(true);
        expect(bar().indexOf("Drei")).toBe(bar().indexOf("Eins & <Zwei>") - 1);
        expect(details().getByRole("heading", { name: "Drei" })).toBeVisible();
        expect(drag(inBar("Drei"), inBar("Save"), "after")).toBe(true);
        expect(bar().slice(0, 2)).toEqual(["Save", "Drei"]);
        await user.click(undo());
        await user.click(undo());
        expect(bar()).toEqual(before);
    });

    it("puts buttons into an open menu and takes them out again", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(inBar("Export to Excel"));
        const [first, ...others] = entries("Export to Excel");
        expect(drag(inBar("V1"), inMenu("Export to Excel", first!), "after")).toBe(true);
        expect(entries("Export to Excel")).toEqual([first, "V1", ...others]);
        expect(bar()).not.toContain("V1");
        expect(drag(inMenu("Export to Excel", "V1"), inBar("V2"), "before")).toBe(true);
        expect(bar().indexOf("V1")).toBe(bar().indexOf("V2") - 1);
    });

    it("moves buttons and menus of Microsoft as well", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        const before = bar();
        await user.click(inBar("Export to Excel"));
        const inside = entries("Export to Excel");
        expect(drag(inBar("Export to Excel"), inBar(before[0]!), "before")).toBe(true);
        expect(bar()[0]).toMatch(/^Export to Excel/);
        expect(entries("Export to Excel")).toEqual(inside);
        expect(drag(inMenu("Export to Excel", inside[0]!), inBar("V2"), "after")).toBe(true);
        expect(bar()[bar().indexOf("V2") + 1]).toBe(inside[0]);
        await user.click(inBar("Export to Excel"));
        expect(entries("Export to Excel")).toEqual(inside.slice(1));
        await user.click(undo());
        await user.click(undo());
        expect(bar()).toEqual(before);
    });

    it("refuses what cannot be: a button beside itself, a menu in itself, a menu of Microsoft in a menu", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = bar();
        expect(drag(inBar("Drei"), inBar("Drei"), "after")).toBe(false);
        expect(bar()).toEqual(before);

        await addClassic(user, "Neues Menü");
        await user.keyboard("Dokumente{Enter}");
        await user.click(group("Was kommt ins Menü?").getByRole("button", { name: "Zwei" }));
        expect(drag(inBar("Dokumente"), inMenu("Dokumente", "Zwei"), "after")).toBe(false);
        expect(entries("Dokumente")).toEqual(["Zwei"]);
        expect(inBar("Drei")).toHaveAttribute("draggable", "true");
    });
});
