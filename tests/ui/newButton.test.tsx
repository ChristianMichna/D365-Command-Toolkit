import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { addClassic, bar, board, details, field, openWindow, undo } from "../support/openWindow";

const list = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const chain = (name: string) => within(screen.getByRole("article", { name }));
const panel = () => screen.getByRole("complementary", { name: "Details" });
const INCOMPLETE = "Noch unvollständig: Aktion fehlt";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
async function addButton(user: User, label = "Freigeben") {
    await user.click(await list().findByRole("button", { name: "Neuer Button" }));
    await user.keyboard(`${label}{Enter}`);
}

describe("a new button", () => {
    it("is filled from left to right: label, conditions, function", async () => {
        const { user } = await openWindow(/^Formular/);
        await addButton(user);
        // Typing went right into the label.
        expect(field("Beschriftung")).toHaveValue("Freigeben");
        expect(list().getByRole("button", { name: /^Freigeben\s*modern\s*neu/ })).toHaveAttribute("aria-pressed", "true");
        expect(bar().slice(bar().indexOf("Eins & <Zwei>"))[1]).toBe("Freigeben");
        expect(screen.getByText(INCOMPLETE)).toBeVisible();

        const conditions = within(chain("Freigeben").getByRole("group", { name: "Erscheint, wenn" }));
        expect(conditions.getByText("Immer zu sehen")).toBeVisible();
        await user.click(conditions.getByRole("button", { name: "Bedingung hinzufügen" }));
        await user.click(details().getByRole("button", { name: /^canRun.*benutzt von 3 Buttons/ }));
        expect(conditions.getByRole("button", { name: /^canRun/ })).toBeVisible();

        await user.click(chain("Freigeben").getByRole("button", { name: /Aktion wählen/ }));
        await user.click(await details().findByRole("button", { name: "cmdkit_/lab.js" }));
        await user.click(await details().findByRole("button", { name: "cmdkit.hello" }));
        expect(chain("Freigeben").getByRole("button", { name: /^hello/ })).toBeVisible();
        expect(within(details().getByRole("region", { name: "Übergibt" })).getByRole("listitem")).toHaveTextContent("Das Formular");
        expect(screen.queryByText(INCOMPLETE)).toBeNull();
        await user.click(details().getByRole("button", { name: "Fertig" }));
        expect(field("Beschriftung")).toHaveValue("Freigeben");
        // The label only takes the focus right after the button was added.
        expect(panel()).toHaveFocus();
    });

    it("has a panel that keeps the keyboard, whatever the user picks or closes", async () => {
        const { user } = await openWindow(/^Formular/);
        const click = async (name: string | RegExp) => user.click(await details().findByRole("button", { name }));
        await user.click(await chain("Eins & <Zwei>").findByRole("button", { name: /^hello/ }));
        await click("Andere Datei");
        expect(panel()).toHaveFocus();
        await click("cmdkit_/lab.js");
        expect(panel()).toHaveFocus();
        await click("Fertig");
        expect(panel()).toHaveFocus();
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: "Bedingung hinzufügen" }));
        await click("Fertig");
        expect(panel()).toHaveFocus();
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ }));
        await click("Bedingung entfernen");
        expect(panel()).toHaveFocus();
        await addButton(user);
        await user.click(chain("Freigeben").getByRole("button", { name: /Aktion wählen/ }));
        await click("cmdkit_/lab.js");
        await user.type(details().getByRole("textbox", { name: "Name der Funktion" }), "app.approve{Enter}");
        expect(chain("Freigeben").getByRole("button", { name: /^approve/ })).toBeVisible();
        expect(panel()).toHaveFocus();
    });

    it("can be the first one of a place", async () => {
        const { user } = await openWindow(/^Subgrid/);
        await addButton(user);
        expect(board()).toEqual(["Freigeben"]);
        expect(bar()).toContain("Freigeben");
        expect(chain("Freigeben").getByText("Nur ohne markierte Zeile")).toBeVisible();
    });

    it("can only be added once it is known which names are taken", async () => {
        const { user, hold, openTable } = await openWindow(/^Formular/);
        const release = hold("ribboncommands?$select=command,entity");
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await openTable();
        expect(list().getByRole("button", { name: "Neuer Button" })).toBeDisabled();
        release();
        await expect.poll(() => list().getByRole("button", { name: "Neuer Button" })).toBeEnabled();
    });
});

describe("the conditions a button can take over", () => {
    it("come from the buttons of the same bar, the user's own first, and none is offered twice", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await addClassic(user, "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        await user.click(chain("Freigeben").getByRole("button", { name: "Bedingung hinzufügen" }));
        const offered = (name: string) =>
            within(details().getByRole("region", { name }))
                .getAllByRole("button")
                .map((each) => each.textContent);
        expect(offered("Von deinen Buttons").join()).toMatch(/Genau 1 Zeile ausgewählt/);
        const microsofts = offered("Von Microsoft");
        expect(microsofts.join()).toMatch(/Benutzer darf löschen/);
        // An own one says the same already.
        expect(microsofts.join()).not.toMatch(/Genau 1 Zeile ausgewählt/);
        expect(new Set(microsofts).size).toBe(microsofts.length);

        await user.click(details().getByRole("button", { name: /^Benutzer darf löschen/ }));
        expect(offered("Von Microsoft").join()).not.toMatch(/Benutzer darf löschen/);
        expect(chain("Freigeben").getByRole("button", { name: /^Benutzer darf löschen/ })).toBeVisible();
        expect(panel()).toHaveFocus();
    });

    it("can be taken away again", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ }));
        await user.click(details().getByRole("button", { name: "Bedingung entfernen" }));
        expect(chain("Eins & <Zwei>").queryByRole("button", { name: /^canRun/ })).toBeNull();
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        await user.click(undo());
        expect(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ })).toBeVisible();
    });
});

describe("the function of a button", () => {
    const openFunction = async (user: Awaited<ReturnType<typeof openWindow>>["user"]) =>
        user.click(await chain("Eins & <Zwei>").findByRole("button", { name: /^hello/ }));

    const passes = () => within(details().getByRole("region", { name: "Übergibt" }));
    const click = (user: User, name: string) => user.click(details().getByRole("button", { name }));
    const add = async (user: User, name: RegExp) => {
        await click(user, "Wert hinzufügen");
        await user.click(within(details().getByRole("region", { name: "Welcher Wert?" })).getByRole("button", { name }));
    };

    it("can be changed, also what it gets", async () => {
        const { user } = await openWindow(/^Formular/);
        await openFunction(user);
        expect(await details().findByRole("button", { name: "cmdkit.hello" })).toHaveAttribute("aria-pressed", "true");
        await user.click(details().getByRole("button", { name: "cmdkit.canRun" }));
        expect(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun.*lab\.js$/ })).toBeVisible();
        await click(user, "Wert 1 entfernen: Das Formular");
        expect(passes().getByText("Nichts")).toBeVisible();

        // A value of the user's own can be typed in right away.
        await add(user, /^Text/);
        await user.keyboard("frei");
        // A copied text may bring along what no XML can hold.
        await user.paste("\u000bgeben");
        await user.keyboard("{Enter}");
        await add(user, /^Zahl/);
        await user.keyboard("1,5{Enter}");
        await add(user, /^ID des Datensatzes/);
        expect(panel()).toHaveFocus();
        await click(user, "Wert 3 nach oben: ID des Datensatzes");
        const order = () => passes().getAllByRole("listitem");
        expect(order()[1]).toHaveTextContent("ID des Datensatzes");
        expect(within(order()[0]!).getByRole("textbox", { name: "Text" })).toHaveValue("freigeben");
        expect(within(order()[2]!).getByRole("textbox", { name: "Zahl" })).toHaveValue("1.5");
        // What is no number changes nothing.
        await user.clear(field("Zahl"));
        await user.type(field("Zahl"), "viele{Enter}");
        expect(field("Zahl")).toHaveValue("1.5");
        // One or a thousand? Nobody knows.
        await user.clear(field("Zahl"));
        await user.type(field("Zahl"), "1.000{Enter}");
        expect(field("Zahl")).toHaveValue("1.5");
        await add(user, /^Ja oder Nein/);
        await user.click(passes().getByRole("button", { name: "Nein" }));
        expect(passes().getByRole("button", { name: "Nein" })).toHaveAttribute("aria-pressed", "true");
        await user.click(undo());
        expect(passes().getByRole("button", { name: "Ja" })).toHaveAttribute("aria-pressed", "true");
        await click(user, "Fertig");
        expect(details().getByText('"freigeben", ID des Datensatzes, 1.5, Ja')).toBeVisible();
        await user.click(screen.getByRole("button", { name: /^Veröffentlichen/ }));
        expect(await screen.findByText('Ein Klick ruft canRun("freigeben", ID des Datensatzes, 1.5, Ja) auf')).toBeVisible();
    });

    it("can be picked again when the environment has a file the app does not run", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const command = tables.ribboncommands!.find(({ command }) => command === "cmdkit.lab.R1.Command")!;
            command.commanddefinition = String(command.commanddefinition).replace("$webresource:", "");
        });
        await openFunction(user);
        const notice = await details().findByText(/Die App führt „cmdkit_\/lab\.js“ nicht aus/);
        await user.click(await details().findByRole("button", { name: "cmdkit.hello" }));
        await waitFor(() => expect(notice).not.toBeInTheDocument());
    });

    it("does not take the keyboard away when an undo brings a text back", async () => {
        const { user } = await openWindow(/^Formular/);
        await openFunction(user);
        await add(user, /^Text/);
        await user.keyboard("a{Enter}");
        await click(user, "Wert 2 entfernen: Text");
        await add(user, /^Text/);
        undo().focus();
        await user.keyboard("{Enter}{Enter}");
        expect(field("Text")).toHaveValue("a");
        expect(undo()).toHaveFocus();
    });

    it("shows a yes another tool has written as 1", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const command = tables.ribboncommands!.find(({ command }) => command === "cmdkit.lab.R1.Command")!;
            command.commanddefinition = String(command.commanddefinition).replace(/<CrmParameter[^>]*>/, '<BoolParameter Value="1" />');
        });
        await openFunction(user);
        expect(passes().getByRole("button", { name: "1" })).toHaveAttribute("aria-pressed", "true");
        await user.click(passes().getByRole("button", { name: "Ja" }));
        expect(passes().queryByRole("button", { name: "1" })).toBeNull();
    });

    it("can be typed in when the tool does not find it", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            tables.webresourceset!.push({ name: "cmdkit_/bundle.js", webresourcetype: 3, content: btoa("load(function () {});"), dependencyxml: null });
        });
        await openFunction(user);
        await user.click(details().getByRole("button", { name: "Andere Datei" }));
        await user.type(await details().findByRole("searchbox", { name: "Datei suchen" }), "bundle");
        await user.click(details().getByRole("button", { name: "cmdkit_/bundle.js" }));
        expect(await details().findByText(/lässt sich keine Funktion erkennen/)).toBeVisible();
        await user.type(details().getByRole("textbox", { name: "Name der Funktion" }), "app.approve{Enter}");
        expect(chain("Eins & <Zwei>").getByRole("button", { name: /^approve/ })).toBeVisible();
        // The check has looked into the file.
        expect(await details().findByText(/Die Funktion „app\.approve“ gibt es in keinem Skript/)).toBeVisible();
    });

    it("belongs to Microsoft for a button that runs one of its commands, so there is nothing to change", async () => {
        await openWindow(/^Formular/, ({ tables }) => {
            const row = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            row.rdx = String(row.rdx).replace(/Command="[^"]*"/, 'Command="Mscrm.SavePrimary"');
        });
        expect(await chain("Eins & <Zwei>").findByText("Befehl von außerhalb")).toBeVisible();
        expect(chain("Eins & <Zwei>").queryByRole("button", { name: /Befehl von außerhalb|Bedingung hinzufügen/ })).toBeNull();
    });
});
