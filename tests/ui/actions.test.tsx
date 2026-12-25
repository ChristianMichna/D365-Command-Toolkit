/** What a click on a button does. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { details, openWindow, undo } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const chain = (name: string) => within(screen.getByRole("article", { name }));
const click = async (user: User, name: string | RegExp) => user.click(await details().findByRole("button", { name }));
const actions = () =>
    within(details().getByRole("region", { name: "Passiert in dieser Reihenfolge" }))
        .getAllByRole("listitem")
        .map((each) => each.textContent);
const openAction = async (user: User) => user.click(await chain("Eins & <Zwei>").findByRole("button", { name: /^hello/ }));

const withAddresses = (world: FakeWorld) => {
    const command = world.tables.ribboncommands!.find((row) => row.command === "cmdkit.lab.R1.Command")!;
    const urls = '<Actions><Url Address="https://a.com" /><Url Address="https://b.com" />';
    command.commanddefinition = String(command.commanddefinition).replace("<Actions>", urls);
};

describe("several actions of a button", () => {
    it("happen in the order the user gives them", async () => {
        const { user } = await openWindow(/^Formular/);
        await openAction(user);
        expect(details().getByRole("heading", { name: "Funktion aufrufen" })).toBeVisible();
        expect(details().queryByRole("button", { name: "Weitere Aktion" })).toBeNull();
        await click(user, "Weitere Aktionen einblenden");

        await click(user, "Weitere Aktion");
        expect(actions()).toEqual(["hello"]);
        await click(user, /^Adresse öffnen/);
        await user.type(details().getByRole("textbox", { name: "Adresse" }), "example.com");
        await click(user, "Hinzufügen");
        expect(details().getByRole("alert")).toHaveTextContent(/muss mit https:\/\//);
        await user.clear(details().getByRole("textbox", { name: "Adresse" }));
        await user.type(details().getByRole("textbox", { name: "Adresse" }), "https://example.com{Enter}");
        expect(actions()).toEqual(["hello", "https://example.com"]);
        expect(screen.getByRole("complementary", { name: "Details" })).toHaveFocus();
        // The new one is open, and a wrong address does not take the place of the right one.
        const address = details().getByRole("textbox", { name: "Adresse" });
        await user.clear(address);
        await user.keyboard("example.com{Enter}");
        expect(details().getByRole("alert")).toHaveTextContent(/muss mit/);
        await user.clear(address);
        await user.keyboard("/main.aspx{Enter}");
        expect(details().getByRole("alert")).toBeEmptyDOMElement();
        expect(actions()).toEqual(["hello", "/main.aspx"]);

        await click(user, "Weitere Aktion");
        await click(user, "cmdkit_/lab.js");
        await click(user, "cmdkit.canRun");
        expect(actions()).toEqual(["hello", "/main.aspx", "canRun"]);
        await click(user, "Aktion 3 nach oben: canRun");
        expect(actions()).toEqual(["hello", "canRun", "/main.aspx"]);
        // The one the user works with stays open.
        expect(details().getByRole("button", { name: "cmdkit.canRun" })).toHaveAttribute("aria-pressed", "true");
        await click(user, "Aktion 1 entfernen: hello");
        expect(actions()).toEqual(["canRun", "/main.aspx"]);
        expect(details().getByRole("button", { name: "cmdkit.canRun" })).toHaveAttribute("aria-pressed", "true");
        expect(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun.*main\.aspx/ })).toBeVisible();
        await user.click(undo());
        expect(actions()).toEqual(["hello", "canRun", "/main.aspx"]);
    });

    it("get no text that was meant for another one", async () => {
        const { user } = await openWindow(/^Formular/, withAddresses);
        await user.click(await chain("Eins & <Zwei>").findByRole("button", { name: /^https/ }));
        await click(user, "Weitere Aktionen einblenden");
        const address = () => details().getByRole("textbox", { name: "Adresse" });
        await user.clear(address());
        await user.keyboard("a2.com");
        await click(user, "Aktion 2 nach oben: https://b.com");
        expect(address()).toHaveValue("https://b.com");
        await user.clear(address());
        await user.keyboard("b2.com{Enter}");
        expect(address()).toHaveValue("b2.com");
        await user.click(undo());
        expect(address()).toHaveValue("https://a.com");
        expect(details().getByRole("alert")).toBeEmptyDOMElement();
        await user.clear(address());
        await user.keyboard("a2.com{Enter}{Escape}");
        expect(address()).toHaveValue("https://a.com");
    });

    it("show also without the switch, and the window says how to change them", async () => {
        const { user } = await openWindow(/^Formular/, withAddresses);
        await user.click(await chain("Eins & <Zwei>").findByRole("button", { name: /^https:\/\/a\.com/ }));
        expect(details().getByText(/kannst du ändern, sobald du weitere Aktionen einblendest/)).toBeVisible();
        await click(user, "Weitere Aktionen einblenden");
        expect(actions()).toEqual(["https://a.com", "https://b.com", "hello"]);
        expect(details().getByText(/Zu sehen bleibt nur die letzte/)).toBeVisible();
        await click(user, "Aktion 2 entfernen: https://b.com");
        expect(details().queryByText(/Zu sehen bleibt nur die letzte/)).toBeNull();
        await click(user, "Aktion 2 entfernen: hello");
        expect(details().getByRole("textbox", { name: "Adresse" })).toHaveValue("https://a.com");
    });
});
