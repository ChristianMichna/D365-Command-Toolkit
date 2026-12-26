/** The window on the demo environment, and the ways a test looks at it. */
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFakeHost } from "../../src/adapters/fake/fakeHost";
import { demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseRows, Environment } from "../../src/core/ports";
import { App } from "../../src/ui/App";
import { createGatedClient } from "./gatedClient";

export const details = () => within(screen.getByRole("complementary", { name: "Details" }));
export const choice = (group: string, name: string) => within(details().getByRole("group", { name: group })).getByRole("button", { name });
export const board = () => screen.getAllByRole("article").map((chain) => chain.getAttribute("aria-label"));
export const bar = () =>
    within(screen.getByRole("group", { name: "Leiste" }))
        .getAllByRole("button")
        .map((button) => button.textContent);
export const undo = () => screen.getByRole("button", { name: "Rückgängig" });
export const field = (name: string) => details().getByRole("textbox", { name });

type Hold = ReturnType<typeof createGatedClient>["hold"];

export async function openWindow(
    place: RegExp,
    change: (world: FakeWorld, hold: Hold) => void = () => {},
    firstEnvironment?: () => Promise<Environment>,
    actions: Partial<DataverseRows> = {},
) {
    const world = demoWorld();
    const gated = createGatedClient({ getJson: (url) => fake.client.getJson(url) });
    change(world, gated.hold);
    const fake = createFakeHost(world);
    Object.assign(fake.actions, actions);
    const user = userEvent.setup();
    /** The addresses the window has opened in the browser. */
    const opened: string[] = [];
    let isOpening = true;
    /** What stands behind the window. A test may put something else in the place of a part. */
    const host = {
        ...fake,
        client: gated.client,
        loadEnvironment: () =>
            firstEnvironment && isOpening ? firstEnvironment() : Promise.resolve({ name: "Contoso", url: "https://contoso.example", stage: "Dev" }),
        openPage: (url: string) => Promise.resolve(opened.push(url)),
        wait: () => Promise.resolve(),
    };
    const openApp = () => render(<App host={host} locale="de" />);
    openApp();
    isOpening = false;
    const openTable = async () => {
        await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
        await user.click(await screen.findByRole("button", { name: /^Command Lab/ }));
        await user.click(screen.getByRole("button", { name: place }));
    };
    await openTable();
    await screen.findByRole("group", { name: "Leiste" });
    /** Starts the tool anew, without waiting for the bar. */
    const openAgain = () => {
        cleanup();
        openApp();
        return openTable();
    };
    return { ...gated, user, openTable, openAgain, world, fake, host, opened };
}
export const type = async (user: ReturnType<typeof userEvent.setup>, name: string, text: string) => {
    await user.clear(field(name));
    await user.type(field(name), text);
};

/** Lets the window offer new buttons of the ribbon, too, and adds one. */
export async function addClassic(user: ReturnType<typeof userEvent.setup>, name: "Neuer Button" | "Neues Menü") {
    await user.click(screen.getByRole("button", { name: "Einstellungen" }));
    const offer = screen.getByRole("switch", { name: "Klassische Buttons anlegen" });
    if (offer.getAttribute("aria-checked") !== "true") await user.click(offer);
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    await user.click(await screen.findByRole("button", { name }));
    await user.click(within(screen.getByRole("group", { name })).getByRole("button", { name: /^Klassisch/ }));
}
