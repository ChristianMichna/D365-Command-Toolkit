/** The user arranges the window: every panel can be made wider or put away, and is still like that the next time. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { board, details, openWindow } from "../support/openWindow";

const NAMES = { list: "Breite der Liste", details: "Breite der Details", preview: "Höhe der Vorschau" };
const edge = (area: keyof typeof NAMES) => screen.getByRole("separator", { name: NAMES[area] });
const size = (area: keyof typeof NAMES) => Number(edge(area).getAttribute("aria-valuenow"));
const button = (name: RegExp) => screen.getByRole("button", { name });
const preview = () => screen.queryByRole("group", { name: "Leiste" });
const ownButtons = () => screen.queryByRole("region", { name: "Eigene Buttons" });
const card = (name: string) => within(screen.getByRole("article", { name })).getAllByRole("button")[0]!;

describe("the edge of a panel", () => {
    it("follows the mouse, away from its panel makes it bigger", async () => {
        await openWindow(/^Formular/);
        const drag = (area: keyof typeof NAMES, to: { clientX?: number; clientY?: number }) => {
            fireEvent.pointerDown(edge(area), { clientX: 500, clientY: 500, button: 0, pointerId: 1 });
            fireEvent.pointerMove(edge(area), { clientX: 500, clientY: 500, ...to, pointerId: 1 });
            fireEvent.pointerUp(edge(area), { pointerId: 1 });
            // The mouse goes on without the button.
            fireEvent.pointerMove(edge(area), { clientX: 0, clientY: 0, pointerId: 1 });
        };
        const before = { list: size("list"), details: size("details"), preview: size("preview") };
        drag("list", { clientX: 540 });
        drag("details", { clientX: 460 });
        drag("preview", { clientY: 460 });
        expect({ list: size("list"), details: size("details"), preview: size("preview") }).toEqual({
            list: before.list + 40,
            details: before.details + 40,
            preview: before.preview + 40,
        });
    });

    it("goes with the arrow keys as far as its limits, and back with a double click", async () => {
        const { user } = await openWindow(/^Formular/);
        const usual = size("list");
        edge("list").focus();
        await user.keyboard("{ArrowRight}{ArrowRight}{ArrowLeft}");
        expect(size("list")).toBeGreaterThan(usual);
        await user.keyboard("{Home}{ArrowLeft}");
        expect(size("list")).toBe(Number(edge("list").getAttribute("aria-valuemin")));
        await user.keyboard("{End}{ArrowRight}");
        expect(size("list")).toBe(Number(edge("list").getAttribute("aria-valuemax")));
        // The key belongs to the edge now, not to the selected button.
        const before = board();
        await user.keyboard("{Delete}");
        expect(board()).toEqual(before);
        await user.dblClick(edge("list"));
        expect(size("list")).toBe(usual);
    });

    it("is there for the changes before a publish, too", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Zwei"));
        await user.keyboard("{Delete}");
        await user.click(button(/^Veröffentlichen/));
        const changes = screen.getByRole("separator", { name: "Breite der Liste" });
        changes.focus();
        const usual = Number(changes.getAttribute("aria-valuenow"));
        await user.keyboard("{ArrowRight}");
        expect(Number(changes.getAttribute("aria-valuenow"))).toBeGreaterThan(usual);
    });
});

describe("a panel the user puts away", () => {
    it("leaves a button that brings it back, with the keyboard on it", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(button(/^Liste ausblenden/));
        expect(ownButtons()).toBeNull();
        expect(button(/^Liste einblenden/)).toHaveFocus();
        await user.click(button(/^Liste einblenden/));
        expect(ownButtons()).toBeVisible();

        await user.click(button(/^Vorschau ausblenden/));
        expect(preview()).toBeNull();
        await user.click(button(/^Vorschau einblenden/));
        expect(preview()).toBeVisible();

        await user.click(button(/^Details ausblenden/));
        expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
        expect(button(/^Details einblenden/)).toHaveFocus();
        await user.click(button(/^Details einblenden/));
        expect(details().getByRole("heading")).toBeVisible();
    });

    it("goes and comes with the same keys as in VS Code", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.keyboard("{Control>}b{/Control}");
        expect(ownButtons()).toBeNull();
        await user.keyboard("{Control>}j{/Control}");
        expect(preview()).toBeNull();
        await user.keyboard("{Control>}{Alt>}b{/Alt}{/Control}");
        expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
        await user.keyboard("{Control>}bj{Alt>}b{/Alt}{/Control}");
        expect(ownButtons()).toBeVisible();
        expect(preview()).toBeVisible();
        expect(details().getByRole("heading")).toBeVisible();
    });

    it("goes also when the user has clicked something in or beside it before", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Zwei"));
        await user.click(button(/^Details ausblenden/));
        expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
        await user.click(card("Drei"));
        await user.keyboard("{Control>}{Alt>}b{/Alt}{/Control}");
        expect(button(/^Details ausblenden/)).toBeVisible();
        await user.keyboard("{Control>}{Alt>}b{/Alt}{/Control}");
        expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
    });

    it("still shows the details of what the user clicks on, and only then", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(button(/^Details ausblenden/));
        await user.click(card("Zwei"));
        expect(details().getByRole("heading", { name: "Zwei" })).toBeVisible();
        await user.click(button(/^Details schließen/));
        expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
    });
});

describe("the arrangement", () => {
    it("is still there the next time", async () => {
        const { user, host, openAgain } = await openWindow(/^Formular/);
        edge("details").focus();
        await user.keyboard("{ArrowLeft}");
        const chosen = size("details");
        await user.click(button(/^Vorschau ausblenden/));
        await waitFor(async () => expect(await host.localStore.get("layout")).toEqual({ sizes: { details: chosen }, closed: ["preview"] }));
        await openAgain();
        await waitFor(() => expect(size("details")).toBe(chosen));
        expect(button(/^Vorschau einblenden/)).toBeVisible();
        expect(button(/^Vorschau einblenden/)).not.toHaveFocus();
    });

    it("begins as usual with an entry nobody can read, and stays within its limits", async () => {
        const { host, openAgain } = await openWindow(/^Formular/);
        const usual = size("list");
        await host.localStore.set("layout", { sizes: { list: "wide", details: 99999, other: 3 }, closed: ["nothing", 5] });
        await openAgain();
        await waitFor(() => expect(size("details")).toBe(Number(edge("details").getAttribute("aria-valuemax"))));
        expect(size("list")).toBe(usual);
        expect(ownButtons()).toBeVisible();
    });

    it("works on a computer that keeps nothing", async () => {
        const { user, host } = await openWindow(/^Formular/);
        const set = vi.spyOn(host.localStore, "set").mockRejectedValue(new Error("full"));
        await user.click(button(/^Liste ausblenden/));
        await waitFor(() => expect(set).toHaveBeenCalledWith("layout", expect.anything()));
        expect(ownButtons()).toBeNull();
    });
});
