import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../src/ui/App";
import { BUSY } from "../support/publishing";
import { details, openWindow, type } from "../support/openWindow";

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
    expect(screen.getByRole("button", { name: "Einstellungen" })).toHaveFocus();

    expect(details().getByRole("heading", { name: "Zwei" })).toBeVisible();
    expect(details().getByText("cmdkit.lab.R2.Button")).toBeVisible();
    expect(details().getByText("cmdkit.lab.R2.Command")).toBeVisible();
    expect(details().getByText("Sequence").nextSibling).toHaveTextContent(/^\d+$/);
    expect(details().queryByText(/in den Einstellungen/)).toBeNull();
    await user.click(within(screen.getByRole("group", { name: "Leiste" })).getByRole("button", { name: "Save" }));
    expect(details().getByText("Mscrm.Form.cmdkit_lab.Save")).toBeVisible();
    expect(details().getByText("Sequence").nextSibling).toHaveTextContent(/^\d+$/);

    // Every way through the window leads out of the settings.
    await toggle(user);
    await user.click(screen.getByRole("button", { name: "Verlauf" }));
    expect(screen.queryByRole("switch")).toBeNull();
    expect(await screen.findByRole("heading", { name: /^Verlauf/ })).toBeVisible();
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

it("lets experts say what counts while the value of a column is not known", async () => {
    const { user } = await openWindow(/^Formular/);
    await toggle(user);
    await user.click(feature("Verhalten bei Fehlern"));
    await toggle(user);
    const choice = (name: string) => within(details().getByRole("group", { name: "Wenn die Spalte leer ist oder fehlt" })).getByRole("button", { name });
    await user.click(ownButton(/^Zwei/));
    const chain = within(screen.getByRole("article", { name: "Zwei" }));
    await user.click(chain.getByRole("button", { name: "Bedingung hinzufügen" }));
    await user.click(within(details().getByRole("region", { name: "Neu" })).getByRole("button", { name: /^Spaltenwert/ }));
    await user.click(await details().findByRole("button", { name: /^Name/ }));
    await type(user, "ist gleich", "Contoso{Enter}");
    expect(choice("Bedingung trifft nicht zu")).toHaveAttribute("aria-pressed", "true");
    // The text the user leaves with the click counts too.
    await type(user, "ist gleich", "Fabrikam");
    await user.click(choice("Bedingung trifft zu"));
    expect(details().getByRole("heading", { name: "Name ist „Fabrikam“" })).toBeVisible();
    expect(choice("Bedingung trifft zu")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByText(/^Ist die Spalte leer/)).toBeVisible();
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

describe("what the tool has added to the environment", () => {
    const PAGE = { solutionid: "33333333-3333-3333-3333-333333333333", uniquename: "cmdkit_open", ismanaged: true, isvisible: true };
    const HELPER = { solutionid: "44444444-4444-4444-4444-444444444444", uniquename: "cmdkit_transport", ismanaged: false, isvisible: true };
    const open = async (...solutions: Array<Record<string, unknown>>) => {
        const window = await openWindow(/^Formular/, ({ tables }) => void tables.solutions!.push(...solutions));
        await toggle(window.user);
        const added = within(screen.getByRole("region", { name: "Vom Tool in Contoso angelegt" }));
        const names = () => window.world.tables.solutions!.map(({ uniquename }) => uniquename);
        return { ...window, added, names };
    };

    it("goes with one click, each on its own", async () => {
        const { user, added, names } = await open(PAGE, HELPER);
        expect(await added.findByText("cmdkit_transport")).toBeVisible();
        await user.click(added.getByRole("button", { name: "Hilfsseite entfernen" }));
        await vi.waitFor(() => expect(added.queryByText("cmdkit_open")).toBeNull());
        expect(names()).toEqual(["cmdkit_lab", "Default", "installed", "cmdkit_transport"]);
        await user.click(added.getByRole("button", { name: "Hilfs-Solution entfernen" }));
        expect(await added.findByText(/^Nichts\. Es gibt hier keine/)).toBeVisible();
        expect(names()).toEqual(["cmdkit_lab", "Default", "installed"]);
    });

    it("never offers a solution that would take tables along", async () => {
        const { added } = await open({ ...HELPER, ismanaged: true });
        expect(await added.findByText(/^Nichts\. Es gibt hier keine/)).toBeVisible();
    });

    it("takes its time without holding up the user, one after the other", async () => {
        const { user, added, fake } = await open(PAGE, HELPER);
        const remove = fake.actions.remove.bind(fake.actions);
        let go = () => {};
        const held = new Promise<void>((resolve) => (go = resolve));
        vi.spyOn(fake.actions, "remove").mockImplementation((table, id) => held.then(() => remove(table, id)));
        await user.click(await added.findByRole("button", { name: "Hilfsseite entfernen" }));
        await user.click(screen.getByRole("button", { name: "Fertig" }));
        expect(ownButton(/^Zwei/)).toBeVisible();

        await toggle(user);
        const again = within(screen.getByRole("region", { name: "Vom Tool in Contoso angelegt" }));
        expect(await again.findByRole("status")).toHaveTextContent("Veröffentlichen und Probeläufe gehen erst danach wieder");
        expect(again.getByRole("button", { name: "Hilfs-Solution entfernen" })).toBeDisabled();
        go();
        await vi.waitFor(() => expect(again.queryByText("cmdkit_open")).toBeNull());
        expect(await again.findByRole("button", { name: "Hilfs-Solution entfernen" })).toBeEnabled();
    });

    it("stays when Dataverse refuses, and says why", async () => {
        const { user, added, fake } = await open(PAGE);
        vi.spyOn(fake.actions, "remove").mockRejectedValue(new Error(BUSY));
        await user.click(await added.findByRole("button", { name: "Hilfsseite entfernen" }));
        expect(await added.findByRole("alert")).toHaveTextContent(
            `Dataverse installiert oder entfernt gerade eine andere Solution und nimmt solange keine zweite an. Versuch es in einer Minute nochmal.${BUSY}`,
        );
        expect(added.getByRole("button", { name: "Hilfsseite entfernen" })).toBeEnabled();
    });

    it("stays when PPTB is connected with another environment by now", async () => {
        const { user, added, host, names } = await open(PAGE);
        host.loadEnvironment = () => Promise.resolve({ name: "Fabrikam", url: "https://fabrikam.example", stage: "Dev" });
        await user.click(await added.findByRole("button", { name: "Hilfsseite entfernen" }));
        expect(await added.findByRole("alert")).toBeVisible();
        expect(names()).toContain("cmdkit_open");
    });
});
