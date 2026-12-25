import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { runAgentTool } from "../../src/core/agent/agentTool";
import { createProposals } from "../../src/core/agent/proposals";
import { createDrafts } from "../../src/core/ribbon/drafts";
import { bar, board, field, openWindow, type } from "../support/openWindow";

type Window = Awaited<ReturnType<typeof openWindow>>;

/** What an AI does beside the window, on the same computer. */
async function propose({ fake: { client, localStore } }: Window) {
    const url = "https://contoso.example";
    const ask = async (input: object) => {
        const answer = await runAgentTool({ solution: "cmdkit_lab", table: "cmdkit_lab", ...input }, () => ({
            client,
            loadDraft: (table) => createDrafts(localStore, url).load(table),
            proposals: () => Promise.resolve(createProposals(localStore, url)),
        }));
        if (answer.status === "error") throw new Error(answer.error);
        return answer.result as { version: string; proposal: { status: string } };
    };
    const { version } = await ask({ action: "read" });
    const changes = [
        { do: "addButton", name: "new", label: "Neuling", place: { after: "cmdkit.lab.R1.Button" } },
        { do: "setIcon", button: "new", icon: "Edit" },
        { do: "setText", button: "cmdkit.lab.R3.Button", text: "label", value: "Three" },
        { do: "hide", button: "Mscrm.Form.cmdkit_lab.Delete" },
        // The tooltip would follow the label.
        { do: "setText", button: "cmdkit.lab.R3.Button", text: "tooltipTitle", value: "Drei" },
    ];
    await ask({ action: "propose", version, changes, summary: "Ein Neuling neben Eins." });
    return async () => (await ask({ action: "read" })).proposal.status;
}

const tile = () => screen.findByRole("button", { name: "Vorschlag deiner KI" }, { timeout: 4_000 });
const choices = () => within(screen.getByRole("complementary", { name: "Auswählen" }));
const labelsIn = (name: string) =>
    within(screen.getByRole("list", { name }))
        .getAllByRole("listitem")
        .map((button) => button.textContent);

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
    await user.click(within(choices().getByRole("group", { name: "Neuling" })).getByRole("checkbox", { name: "Neu" }));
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
