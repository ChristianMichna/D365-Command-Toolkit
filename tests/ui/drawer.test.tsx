/** In a narrow window the details are a drawer: they come when the user needs them and leave the chain in sight otherwise. */
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { field, openWindow, undo } from "../support/openWindow";

const drawer = () => screen.queryByRole("complementary", { name: "Details" });
const card = (name: string) => within(screen.getByRole("article", { name })).getAllByRole("button")[0]!;
const own = (name: RegExp) => within(screen.getByRole("navigation")).getByRole("button", { name });

describe("the details in a narrow window", () => {
    beforeEach(() => {
        const wide = globalThis.matchMedia;
        vi.stubGlobal("matchMedia", (query: string) => Object.assign(wide(query), { matches: true }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it("come with a click on a card, and go again", async () => {
        const { user } = await openWindow(/^Formular/);
        expect(drawer()).toBeNull();
        // Somebody who picks a button in the list wants to see its chain first.
        await user.click(own(/^Zwei/));
        expect(card("Zwei")).toHaveAttribute("aria-pressed", "true");
        expect(drawer()).toBeNull();
        await user.click(card("Zwei"));
        expect(field("Beschriftung")).toHaveValue("Zwei");
        expect(drawer()).toHaveFocus();
        await user.click(screen.getByRole("button", { name: "Details schließen" }));
        expect(drawer()).toBeNull();
        expect(card("Zwei")).toHaveFocus();
    });

    it("stay while the user goes from one card to the next, and go with a click beside them", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Zwei"));
        await user.click(card("Drei"));
        expect(field("Beschriftung")).toHaveValue("Drei");
        await user.click(screen.getByRole("article", { name: "Zwei" }));
        expect(drawer()).toBeNull();
    });

    it("go with Escape, which first brings back the text the user is changing", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Zwei"));
        await user.type(field("Beschriftung"), "!{Escape}");
        expect(field("Beschriftung")).toHaveValue("Zwei");
        await user.keyboard("{Escape}");
        expect(drawer()).toBeNull();
    });

    it("come with a second click in the list", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(own(/^Zwei/));
        await user.click(own(/^Zwei/));
        expect(field("Beschriftung")).toHaveValue("Zwei");
    });

    it("go together with their button, and stay away until the user wants them", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(screen.getByRole("button", { name: "Neuer Button" }));
        await user.click(undo());
        expect(drawer()).toBeNull();
        await user.click(own(/^Zwei/));
        expect(drawer()).toBeNull();
        await user.click(card("Zwei"));
        await user.click(within(drawer()!).getByRole("button", { name: "Button löschen" }));
        expect(drawer()).toBeNull();
        expect(document.body).not.toHaveFocus();
    });

    it("do not take along what the user is typing for something new", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Eins & <Zwei>"));
        await user.click(screen.getByRole("button", { name: "Symbol ändern" }));
        const search = await screen.findByRole("searchbox", { name: "Symbol suchen" });
        await user.type(search, "sav{Escape}");
        expect(search).toBeVisible();
        await user.click(screen.getByRole("article", { name: "Zwei" }));
        expect(search).toBeVisible();
    });

    it("come at once for something new, and for a button without a card", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(screen.getByRole("button", { name: "Neuer Button" }));
        expect(field("Beschriftung")).toHaveFocus();
        await user.keyboard("{Escape}");
        await user.click(within(screen.getByRole("group", { name: "Leiste" })).getByRole("button", { name: "Save" }));
        expect(within(drawer()!).getByRole("heading", { name: "Save" })).toBeVisible();
    });
});

it("shows the details all the time in a wide window", async () => {
    await openWindow(/^Formular/);
    expect(drawer()).toBeVisible();
    expect(screen.queryByRole("button", { name: "Details schließen" })).toBeNull();
});
