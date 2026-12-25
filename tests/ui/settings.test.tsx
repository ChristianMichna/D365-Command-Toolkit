import { cleanup, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { App } from "../../src/ui/App";
import { details, openWindow } from "../support/openWindow";

type Opened = Awaited<ReturnType<typeof openWindow>>;
type User = Opened["user"];
const toggle = (user: User) => user.click(screen.getByRole("button", { name: "Einstellungen" }));
const feature = (name: string) => screen.getByRole("switch", { name });
const mode = (name: RegExp) => screen.getByRole("button", { name });
const switches = () => screen.getAllByRole("switch").map((each) => each.getAttribute("aria-checked") === "true");
const ownButton = (name: RegExp) => within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name });

it("shows technical names only when the user wants them, without losing the place", async () => {
    const { user } = await openWindow(/^Formular/);
    await user.click(ownButton(/^Zwei/));
    expect(details().queryByText("cmdkit.lab.R2.Button")).toBeNull();
    expect(details().getByText("Technische Namen kannst du in den Einstellungen einblenden.")).toBeVisible();

    await toggle(user);
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
    await user.click(feature("Technische Namen zeigen"));
    await user.click(screen.getByRole("button", { name: "Fertig" }));

    expect(details().getByRole("heading", { name: "Zwei" })).toBeVisible();
    expect(details().getByText("cmdkit.lab.R2.Button")).toBeVisible();
    expect(details().getByText("cmdkit.lab.R2.Command")).toBeVisible();
    expect(details().getByText("Sequence").nextSibling).toHaveTextContent(/^\d+$/);
    expect(details().queryByText(/in den Einstellungen/)).toBeNull();
});

it("switches everything on for experts, or only what the user picks", async () => {
    const { user } = await openWindow(/^Formular/);
    await toggle(user);
    expect(mode(/^Einfach/)).toHaveAttribute("aria-pressed", "true");
    expect(switches()).not.toContain(true);
    await user.click(mode(/^Experte/));
    expect(mode(/^Experte/)).toHaveAttribute("aria-pressed", "true");
    expect(switches()).not.toContain(false);
    await user.click(feature("Technische Namen zeigen"));
    expect(feature("Technische Namen zeigen")).not.toBeChecked();
    expect(mode(/^Experte/)).toHaveAttribute("aria-pressed", "false");
    expect(mode(/^Einfach/)).toHaveAttribute("aria-pressed", "false");
    await user.click(feature("Technische Namen zeigen"));
    expect(mode(/^Experte/)).toHaveAttribute("aria-pressed", "true");
    await user.click(mode(/^Einfach/));
    expect(switches()).not.toContain(true);
});

it("remembers the choice for the next time", async () => {
    const { user, host } = await openWindow(/^Formular/);
    await toggle(user);
    await user.click(feature("Verhalten bei Fehlern"));
    cleanup();
    render(<App host={host} locale="de" />);
    await toggle(user);
    expect(await screen.findByRole("switch", { name: "Verhalten bei Fehlern", checked: true })).toBeVisible();
    expect(feature("Technische Namen zeigen")).not.toBeChecked();
});

it("says when the computer does not keep the choice, which still counts in this window", async () => {
    const { host, user } = await openWindow(/^Formular/);
    cleanup();
    const localStore = { get: () => Promise.resolve({ features: "?" }), set: () => Promise.reject(new Error("Disk full")) };
    render(<App host={{ ...host, localStore }} locale="de" />);
    await toggle(user);
    expect(switches()).not.toContain(true);
    await user.click(mode(/^Experte/));
    expect(await screen.findByRole("alert")).toHaveTextContent("Disk full");
    expect(switches()).not.toContain(false);
});

it("lets experts say what counts when a condition gets no answer", async () => {
    const { user } = await openWindow(/^Formular/);
    const openCondition = async () => {
        await user.click(ownButton(/^Zwei/));
        const chain = within(screen.getByRole("article", { name: "Zwei" }));
        await user.click(within(chain.getByRole("group", { name: "Erscheint, wenn" })).getByRole("button", { name: /^canRun/ }));
    };
    await openCondition();
    const choices = () => details().queryByRole("group", { name: "Wenn die Funktion keine Antwort gibt" });
    expect(choices()).toBeNull();
    await toggle(user);
    await user.click(feature("Verhalten bei Fehlern"));
    await toggle(user);
    const choice = (name: string) => within(choices()!).getByRole("button", { name });
    expect(choice("Bedingung trifft nicht zu")).toHaveAttribute("aria-pressed", "true");
    await user.click(choice("Bedingung trifft zu"));
    expect(choice("Bedingung trifft zu")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByText(/^Liefert die Funktion nichts/)).toBeVisible();
    // What the ribbon says stays when the switch goes off.
    await toggle(user);
    await user.click(mode(/^Einfach/));
    await toggle(user);
    expect(choices()).toBeNull();
    expect(details().getByText(/^Liefert die Funktion nichts/)).toBeVisible();
});
