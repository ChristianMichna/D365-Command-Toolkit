import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { runAgentTool } from "../../src/core/agent/agentTool";
import { createProposals } from "../../src/core/agent/proposals";
import { createDrafts } from "../../src/core/ribbon/drafts";
import { bar, board, field, openWindow, type } from "../support/openWindow";

type Window = Awaited<ReturnType<typeof openWindow>>;

const R1 = "cmdkit.lab.R1.Button";
const R3 = "cmdkit.lab.R3.Button";
const CHANGES = [
    { do: "addButton", name: "new", label: "Neuling", place: { after: R1 } },
    { do: "setIcon", button: "new", icon: "Edit" },
    { do: "setText", button: R3, text: "label", value: "Three" },
    { do: "hide", button: "Mscrm.Form.cmdkit_lab.Delete" },
    // The tooltip would follow the label.
    { do: "setText", button: R3, text: "tooltipTitle", value: "Drei" },
];

/** What an AI does beside the window, on the same computer. */
async function propose({ fake: { client, localStore } }: Window, changes: object[] = CHANGES, target: object = { table: "cmdkit_lab" }) {
    const url = "https://contoso.example";
    const ask = async (input: object) => {
        const answer = await runAgentTool({ solution: "cmdkit_lab", ...target, ...input }, () => ({
            client,
            loadDraft: (table) => createDrafts(localStore, url).load(table),
            proposals: () => Promise.resolve(createProposals(localStore, url)),
        }));
        if (answer.status === "error") throw new Error(answer.error);
        return answer.result as { version: string; proposal: { status: string } };
    };
    const { version } = await ask({ action: "read" });
    await ask({ action: "propose", version, changes, summary: "Ein Neuling neben Eins." });
    return async () => (await ask({ action: "read" })).proposal.status;
}

const tile = () => screen.findByRole("button", { name: "Vorschlag deiner KI" }, { timeout: 4_000 });
const choices = () => within(screen.getByRole("complementary", { name: "Auswählen" }));
const labelsIn = (name: string) =>
    within(screen.getByRole("list", { name }))
        .getAllByRole("listitem")
        .map((button) => button.textContent);

it("shows a proposal for the very top the way the app draws it, and goes on there", async () => {
    const window = await openWindow(/^Formular/);
    const status = await propose(window, [{ do: "addButton", name: "new", label: "Hilfe holen" }], { bar: "top" });
    await window.user.click(await tile());
    expect(await screen.findByText(/^Ganze App, Obere Leiste, /)).toBeVisible();
    // The app shows only the icons there.
    expect(within(await screen.findByRole("list", { name: "Danach" })).getByRole("listitem", { name: "Hilfe holen" })).toHaveTextContent(/^.?$/u);
    await window.user.click(await screen.findByRole("button", { name: "1 Änderung übernehmen" }));
    expect(await screen.findByRole("button", { name: /^Ganze App/ })).toBeVisible();
    expect(board()).toEqual(["Hilfe holen"]);
    await expect.poll(status).toBe("accepted");
});

it("shows what an AI proposes while the window is open, and takes over what the user picks", async () => {
    const window = await openWindow(/^Formular/);
    const { user } = window;
    const status = await propose(window);
    await user.click(await tile());
    expect(await screen.findByText("Ein Neuling neben Eins.")).toBeVisible();
    expect(await screen.findByRole("button", { name: "5 Änderungen übernehmen" })).toBeEnabled();
    expect(board()).toEqual(["Neuling", "Three"]);
    expect(within(screen.getByRole("article", { name: "Neuling" })).getByText("Neu")).toBeVisible();
    expect(labelsIn("Jetzt")).toEqual(expect.arrayContaining(["Drei", "Delete"]));
    expect(labelsIn("Danach")).toEqual(expect.arrayContaining(["Neuling", "Three"]));
    expect(labelsIn("Danach")).not.toContain("Delete");

    // Without the new label the tooltip is still the old one.
    const label = choices().getByRole("checkbox", { name: /^Beschriftung.*Three/ });
    await user.click(label);
    expect(choices().getByRole("checkbox", { name: /Ändert nichts ohne die Änderung, die du abgewählt hast\.$/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "3 Änderungen übernehmen" })).toBeEnabled();
    await user.click(label);

    // The icon is nothing without its button.
    await user.click(within(choices().getByRole("group", { name: "Neuling" })).getByRole("checkbox", { name: "Neu, in jeder App" }));
    expect(choices().getByRole("checkbox", { name: /^Anderes Symbol/ })).toBeDisabled();
    expect(choices().getByText("Braucht eine Änderung, die du abgewählt hast.")).toBeVisible();
    expect(labelsIn("Danach")).not.toContain("Neuling");
    await user.click(screen.getByRole("button", { name: "3 Änderungen übernehmen" }));

    expect(await screen.findByRole("button", { name: "Veröffentlichen 2" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Vorschlag deiner KI" })).not.toBeInTheDocument();
    await expect.poll(bar).toEqual(expect.arrayContaining(["Three"]));
    expect(await status()).toBe("accepted");
    await user.click(screen.getByRole("button", { name: "Rückgängig" }));
    expect(screen.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
});

it("lists what a change does to another button once the user leaves something out", async () => {
    const window = await openWindow(/^Formular/);
    const { user } = window;
    const condition = { type: "display", id: "cmdkit.lab.NurAdmin" };
    await propose(window, [
        { do: "addCondition", button: R3, condition },
        { do: "removeCondition", button: R1, condition },
        { do: "changeCondition", button: R3, condition, to: { kind: "formState", state: "Create" }, forAll: true },
    ]);
    await user.click(await tile());
    const first = await screen.findByRole("group", { name: "Eins & <Zwei>" });
    const [removal, ...others] = within(first).getAllByRole("checkbox");
    expect(others).toEqual([]);
    await user.click(removal!);
    // The condition both buttons share is another one now.
    expect(within(first).getAllByRole("checkbox")).toHaveLength(2);
    expect(within(first).getByRole("checkbox", { name: /^Bedingung geändert/ })).toBeChecked();
    expect(within(first).getByRole("checkbox", { name: /^Bedingung entfernt/ })).not.toBeChecked();
});

it("keeps two new buttons apart when the user leaves one of them out", async () => {
    const window = await openWindow(/^Formular/);
    const { user } = window;
    const add = (name: string) => ({ do: "addButton", name, label: "Neuling", place: { after: R1 } });
    await propose(window, [add("first"), add("second"), { do: "setText", button: "second", text: "label", value: "Bert" }]);
    await user.click(await tile());
    const boxes = (name: string) => within(screen.getByRole("group", { name })).getAllByRole("checkbox");
    await screen.findByRole("group", { name: "Bert" });
    const [first] = boxes("Neuling");
    await user.click(first!);
    expect(boxes("Neuling").map((box) => (box as HTMLInputElement).checked)).toEqual([false]);
    expect(boxes("Bert").map((box) => (box as HTMLInputElement).checked)).toEqual([true, true]);
});

it("says when a button that comes back cannot be shown, because only the app knows how it looks", async () => {
    const id = "Mscrm.Form.cmdkit_lab.OnlyHere";
    const known = "Mscrm.Form.cmdkit_lab.SaveAndClose";
    const window = await openWindow(/^Formular/, ({ tables }) => {
        tables.ribbontabtocommandmaps!.push({ ismanaged: true, entity: "cmdkit_lab", controlid: id });
        const rdx = `<HideCustomAction HideActionId="own.Hide" Location="${id}" />`;
        tables.ribbondiffs!.push({ ismanaged: false, entity: "cmdkit_lab", diffid: "own.Hide", rdx });
    });
    const { user } = window;
    await propose(window, [CHANGES[2]!, { do: "showAgain", button: id }, { do: "showAgain", button: known }]);
    await user.click(await tile());
    const notice = /^„Danach“ zeigt nicht alles, was wieder erscheint/;
    expect(await screen.findByText(notice)).toBeVisible();
    expect(labelsIn("Danach")).toContain("Save & Close");
    await user.click(within(choices().getByRole("group", { name: /OnlyHere/ })).getByRole("checkbox"));
    expect(screen.queryByText(notice)).toBeNull();
});

it("does not speak of buttons that come back when none does and only the look of the hidden ones is unknown", async () => {
    const window = await openWindow(/^Formular/);
    const { user, fake } = window;
    await propose(window, [CHANGES[2]!]);
    const { client } = fake;
    // The bar of another table tells how Microsoft's buttons look.
    fake.client = { getJson: (url) => (/GetClientMetadata.*contact/.test(url) ? Promise.reject(new Error("Offline.")) : client.getJson(url)) };
    await user.click(await tile());
    await screen.findByRole("button", { name: "1 Änderung übernehmen" });
    expect(labelsIn("Danach")).toContain("Three");
    expect(screen.queryByText(/was wieder erscheint/)).toBeNull();
});

it("leaves everything as it is when the user decides later or against it", async () => {
    const window = await openWindow(/^Formular/);
    const { user } = window;
    const status = await propose(window);
    await user.click(await tile());
    await user.click(await screen.findByRole("button", { name: "Als XML vergleichen" }));
    expect(screen.getByText("Jetzt")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Später entscheiden" }));
    expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    await user.click(await tile());
    await user.click(screen.getByRole("button", { name: "Verwerfen" }));
    expect(await screen.findByRole("group", { name: "Leiste" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Vorschlag deiner KI" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
    expect(await status()).toBe("discarded");
});

it("says that a proposal is outdated once the user has gone on", async () => {
    const window = await openWindow(/^Formular/);
    const { user } = window;
    await propose(window);
    const button = await tile();
    await type(user, "Beschriftung", "Uno{Enter}");
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Seit dem Vorschlag hat sich der Ribbon oder dein Entwurf geändert\./);
    expect(screen.queryByRole("button", { name: /übernehmen/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Später entscheiden" }));
    expect(field("Beschriftung")).toHaveValue("Uno");
});
