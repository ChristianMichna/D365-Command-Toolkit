import { cleanup, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { App } from "../../src/ui/App";
import { field, openWindow, type, undo } from "../support/openWindow";

it("goes on with the draft of the last window, and says from when it is", async () => {
    const { user, host, openTable } = await openWindow(/^Formular/);
    expect(screen.queryByText(/Entwurf vom/)).not.toBeInTheDocument();
    await type(user, "Beschriftung", "Uno{Enter}");
    // It has been written.
    await new Promise((resolve) => setTimeout(resolve));
    cleanup();

    render(<App host={host} locale="de" />);
    await openTable();
    expect(await screen.findByRole("status", { name: "Entwurf" })).toHaveTextContent(
        /^Hier geht es mit deinem Entwurf vom \d+\.\d+\.\d+, \d+:\d+ weiter\. Er ist noch nicht veröffentlicht\.$/,
    );
    expect(field("Beschriftung")).toHaveValue("Uno");
    expect(screen.getByRole("button", { name: "Veröffentlichen 1" })).toBeEnabled();
    await user.click(undo());
    expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    expect(screen.queryByRole("status", { name: "Entwurf" })).not.toBeInTheDocument();
});

it("warns when the changes would be lost with the window, until they are kept", async () => {
    const { user, host } = await openWindow(/^Formular/);
    const working = { ...host.localStore };
    Object.assign(host.localStore, { set: () => Promise.reject(new Error("The disk is full.")) });
    await type(user, "Beschriftung", "Uno{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(/^Das Tool kann sich deine letzten Änderungen gerade nicht merken.*The disk is full\./);
    Object.assign(host.localStore, working);
    await user.click(screen.getByRole("button", { name: "Nochmal versuchen" }));
    await expect.poll(() => screen.queryByRole("alert")).toBeNull();
    expect(field("Beschriftung")).toHaveValue("Uno");
});

it("does not touch a draft it cannot read, until the user goes on without it", async () => {
    const { user, host, openTable } = await openWindow(/^Formular/);
    await type(user, "Beschriftung", "Uno{Enter}");
    await new Promise((resolve) => setTimeout(resolve));
    cleanup();
    Object.assign(host.localStore, { get: () => Promise.reject(new Error("Locked.")) });
    render(<App host={host} locale="de" />);
    await openTable();
    expect(await screen.findByText(/^Dein Entwurf zu dieser Tabelle lässt sich gerade nicht lesen\./)).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Beschriftung" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ohne den Entwurf weiter" }));
    await expect.poll(() => field("Beschriftung")).toHaveValue("Eins & <Zwei>");
});
