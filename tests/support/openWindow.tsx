/** The window on the demo environment, and the ways a test looks at it. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { App } from "../../src/ui/App";
import { createGatedClient } from "./gatedClient";

export const details = () => within(screen.getByRole("complementary", { name: "Details" }));
export const board = () => screen.getAllByRole("article").map((chain) => chain.getAttribute("aria-label"));
export const bar = () =>
    within(screen.getByRole("group", { name: "Leiste" }))
        .getAllByRole("button")
        .map((button) => button.textContent);
export const undo = () => screen.getByRole("button", { name: "Rückgängig" });
export const field = (name: string) => details().getByRole("textbox", { name });

export async function openWindow(place: RegExp, change: (world: FakeWorld) => void = () => {}) {
    const world = demoWorld();
    change(world);
    const gated = createGatedClient(createFakeDataverseClient(world));
    const user = userEvent.setup();
    render(
        <App client={gated.client} loadEnvironment={() => Promise.resolve({ name: "Contoso", url: "https://contoso.example", stage: "Dev" })} locale="de" />,
    );
    const openTable = async () => {
        await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
        await user.click(await screen.findByRole("button", { name: /^Command Lab/ }));
        await user.click(screen.getByRole("button", { name: place }));
    };
    await openTable();
    await screen.findByRole("group", { name: "Leiste" });
    return { ...gated, user, openTable };
}
export const type = async (user: ReturnType<typeof userEvent.setup>, name: string, text: string) => {
    await user.clear(field(name));
    await user.type(field(name), text);
};
