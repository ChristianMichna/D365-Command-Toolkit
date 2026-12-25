import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { openWindow, type } from "../support/openWindow";

const column = (name: string) => within(screen.getByRole("region", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const openAdding = async (user: User) => {
    await user.click(button(/^Command Lab/));
    await user.click(button("Weitere Tabelle aufnehmen"));
};
const pick = async (user: User, table: RegExp) => user.click(await column("Tabelle aufnehmen").findByRole("button", { name: table }));
const publish = async (user: User) => {
    await user.click(button(/^Veröffentlichen/));
    await user.click(await screen.findByRole("button", { name: "In Contoso veröffentlichen" }));
};
/** For what must not happen: everything the fake still has to answer is there by then. */
const settled = () => act(() => new Promise((resolve) => setTimeout(resolve, 200)));

describe("a table the solution does not have", () => {
    it("can be added on the way to its buttons", async () => {
        const { user } = await openWindow(/^Formular/);
        await openAdding(user);
        const search = await screen.findByRole("searchbox", { name: "In allen Tabellen suchen" });
        expect(search).toHaveFocus();
        expect(button("In die Solution aufnehmen")).toBeDisabled();
        expect(button(/^Formular/)).toBeDisabled();
        await user.type(search, "acc");
        await pick(user, /^Account/);
        await user.click(button("In die Solution aufnehmen"));

        // Back at the tables of the solution, with the new one picked.
        expect(await screen.findByRole("region", { name: "Tabelle" })).toBeVisible();
        expect(column("Tabelle").getByRole("button", { name: /^Account/ })).toHaveAttribute("aria-pressed", "true");
        await user.click(button(/^Formular/));
        await user.click(await screen.findByRole("button", { name: "Neuer Button" }));
        await type(user, "Beschriftung", "Anrufen{Enter}");
        await publish(user);
        expect(await screen.findByRole("heading", { name: /^Angekommen/ })).toBeVisible();
    });

    it("says why it is not confirmed, whatever is picked by then, and is in the list when it got there all the same", async () => {
        const { user, host, fake, hold } = await openWindow(/^Formular/);
        await openAdding(user);
        await pick(user, /^Contact/);
        host.actions = { ...host.actions, execute: () => Promise.reject(new Error("No rights.")) };
        const release = hold("LogicalName eq 'contact'");
        await user.click(button("In die Solution aufnehmen"));
        await pick(user, /^Account/);
        expect(button("Wird aufgenommen …")).toHaveAttribute("aria-disabled", "true");
        release();
        expect(await screen.findByRole("alert")).toHaveTextContent("Nicht bestätigt, dass Contact in der Solution ist.No rights.");

        // Nobody can tell when the connection breaks right after it.
        const online = fake.client;
        host.actions = {
            ...host.actions,
            execute: async (name, parameters) => {
                await fake.actions.execute(name, parameters);
                fake.client = { getJson: () => Promise.reject(new Error("Offline.")) };
            },
        };
        await user.click(button("In die Solution aufnehmen"));
        expect(await screen.findByText(/Offline/)).toBeVisible();
        fake.client = online;
        await user.click(button("Zurück"));
        expect(await column("Tabelle").findByRole("button", { name: /^Account/ })).toBeVisible();
        expect(column("Tabelle").queryByRole("button", { name: /^Contact/ })).toBeNull();
    });

    it("is not picked in another solution the user has gone to meanwhile", async () => {
        const { user, hold } = await openWindow(/^Formular/);
        await openAdding(user);
        await pick(user, /^Contact/);
        const release = hold("LogicalName eq 'contact'");
        await user.click(button("In die Solution aufnehmen"));
        await user.click(button(/^Default Solution/));
        // That one has every table already.
        await column("Tabelle").findByText("Diese Solution enthält keine Tabellen.");
        expect(screen.queryByRole("button", { name: "Weitere Tabelle aufnehmen" })).toBeNull();
        release();
        await settled();
        expect(button(/^Formular/)).toBeDisabled();
        await user.click(button(/^cmdkit_lab/));
        expect(await column("Tabelle").findByRole("button", { name: /^Contact/ })).toBeVisible();
    });

    it("shows that it is on its way, and is added, also when the environment is not known yet", async () => {
        const { user, host } = await openWindow(/^Formular/, undefined, () => Promise.reject(new Error("Offline.")));
        const { loadEnvironment } = host;
        let answer = () => {};
        host.loadEnvironment = () => new Promise((resolve) => (answer = () => resolve(loadEnvironment())));
        await openAdding(user);
        await pick(user, /^Contact/);
        await user.click(button("In die Solution aufnehmen"));
        expect(button("Wird aufgenommen …")).toBeVisible();
        host.loadEnvironment = loadEnvironment;
        answer();
        expect(await screen.findByRole("region", { name: "Tabelle" })).toBeVisible();
        expect(column("Tabelle").getByRole("button", { name: /^Contact/ })).toHaveAttribute("aria-pressed", "true");
    });

    it("leaves no old failure behind when the user goes on with a solution", async () => {
        const { user, host } = await openWindow(/^Formular/);
        await openAdding(user);
        await pick(user, /^Contact/);
        host.actions = { ...host.actions, execute: () => Promise.reject(new Error("No rights.")) };
        await user.click(button("In die Solution aufnehmen"));
        expect(await screen.findByRole("alert")).toBeVisible();
        await user.click(button(/^cmdkit_lab/));
        await user.click(await screen.findByRole("button", { name: "Weitere Tabelle aufnehmen" }));
        expect(await column("Tabelle aufnehmen").findByRole("button", { name: /^Contact/ })).toBeVisible();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("still tells a failure from when the user was at another solution", async () => {
        const { user, host, hold } = await openWindow(/^Formular/);
        await openAdding(user);
        await pick(user, /^Contact/);
        host.actions = { ...host.actions, execute: () => Promise.reject(new Error("No rights.")) };
        const release = hold("LogicalName eq 'contact'");
        await user.click(button("In die Solution aufnehmen"));
        await user.click(button(/^Default Solution/));
        await user.click(button(/^cmdkit_lab/));
        await screen.findByRole("button", { name: "Weitere Tabelle aufnehmen" });
        release();
        await settled();
        // Only the list of the tables was in sight when it failed.
        await user.click(button(/^cmdkit_lab/));
        await user.click(await screen.findByRole("button", { name: "Weitere Tabelle aufnehmen" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("No rights.");
    });

    describe("because somebody has taken it out before the publish", () => {
        async function publishWithoutTable() {
            const opened = await openWindow(/^Formular/);
            await type(opened.user, "Beschriftung", "Uno{Enter}");
            const components = opened.world.tables.solutioncomponents;
            opened.world.tables.solutioncomponents = [];
            await publish(opened.user);
            expect(await screen.findByRole("heading", { name: "Nichts gesendet: Die Tabelle ist nicht in der Solution" })).toBeVisible();
            return { ...opened, components };
        }

        it("comes back with one click, which also publishes", async () => {
            const { user, world } = await publishWithoutTable();
            expect(screen.queryByRole("button", { name: "Nochmal versuchen" })).toBeNull();
            await user.click(button("Aufnehmen und veröffentlichen"));
            expect(await screen.findByRole("heading", { name: /^Angekommen/ })).toBeVisible();
            expect(world.tables.solutioncomponents).toHaveLength(1);
        });

        it("leaves no old failure behind when the user goes back to the draft and publishes again", async () => {
            const { user, host } = await publishWithoutTable();
            const { actions } = host;
            host.actions = { ...actions, execute: () => Promise.reject(new Error("No rights.")) };
            await user.click(button("Aufnehmen und veröffentlichen"));
            expect(await screen.findByText(/No rights/)).toBeVisible();
            await user.click(button("Zurück zum Entwurf"));
            await publish(user);
            expect(await screen.findByRole("heading", { name: "Nichts gesendet: Die Tabelle ist nicht in der Solution" })).toBeVisible();
            expect(screen.queryByText(/No rights/)).toBeNull();
        });

        it("still tells afterwards that another table could not be added meanwhile", async () => {
            const { user, host, hold } = await publishWithoutTable();
            const { actions } = host;
            host.actions = { ...actions, execute: () => Promise.reject(new Error("No rights.")) };
            await openAdding(user);
            await pick(user, /^Contact/);
            const release = hold("LogicalName eq 'contact'");
            await user.click(button("In die Solution aufnehmen"));
            await user.click(button("Ergebnis ansehen"));
            release();
            await settled();
            await user.click(button("Zurück zum Entwurf"));
            await openAdding(user);
            expect(await screen.findByRole("alert")).toHaveTextContent("Nicht bestätigt, dass Contact in der Solution ist.No rights.");
        });

        it("publishes nothing any more once the user has gone back to the draft", async () => {
            const { user, world, hold, host, components } = await publishWithoutTable();
            const sent: string[] = [];
            const { actions } = host;
            host.actions = { ...actions, execute: (name, parameters) => (sent.push(name), actions.execute(name, parameters)) };
            const release = hold("LogicalName eq 'cmdkit_lab'");
            await user.click(button("Aufnehmen und veröffentlichen"));
            await user.click(button("Zurück zum Entwurf"));
            world.tables.solutioncomponents = components!;
            await publish(user);
            expect(await screen.findByRole("heading", { name: /^Angekommen/ })).toBeVisible();
            sent.length = 0;
            release();
            await settled();
            expect(screen.getByRole("heading", { name: /^Angekommen/ })).toBeVisible();
            expect(sent).toEqual(["AddSolutionComponent"]);
        });
    });
});
