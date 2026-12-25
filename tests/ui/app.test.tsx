import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeHost } from "../../src/adapters/fake/fakeHost";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseClient, Environment } from "../../src/core/ports";
import { App } from "../../src/ui/App";
import { createGatedClient } from "../support/gatedClient";

const region = (name: string) => within(screen.getByRole("region", { name }));
const preview = () => region("Vorschau");
const findBar = () => screen.findByRole("group", { name: "Leiste" });
const bar = () => within(preview().getByRole("group", { name: "Leiste" }));
const barLabels = () =>
    bar()
        .getAllByRole("button")
        .map((button) => button.textContent);
const chain = (name: string) => within(screen.getByRole("article", { name }));
const details = () => within(screen.getByRole("complementary", { name: "Details" }));

const contoso = () => Promise.resolve<Environment | null>({ name: "Contoso", url: "https://contoso.example", stage: "Dev" });

async function open(place: RegExp, client: DataverseClient = createFakeDataverseClient(), loadEnvironment = contoso) {
    const user = userEvent.setup();
    render(<App host={{ ...createFakeHost(), client, loadEnvironment }} locale="de" />);
    await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
    await user.click(await screen.findByRole("button", { name: /^Command Lab/ }));
    await user.click(screen.getByRole("button", { name: place }));
    return user;
}

afterEach(() => vi.restoreAllMocks());

/** One text of a stored part of the lab ribbon replaced by another. */
const replaceIn = ({ tables }: FakeWorld, set: string, id: string, from: string, to: string) => {
    const row = tables[set]!.find((each) => Object.values(each).includes(id))!;
    for (const column of ["rdx", "commanddefinition", "ruledefinition"]) if (column in row) row[column] = String(row[column]).replace(from, to);
};
const world = (change: (world: FakeWorld) => void) => {
    const changed = demoWorld();
    change(changed);
    return createFakeDataverseClient(changed);
};

describe("finding a table", () => {
    it("asks for solution, table and place, one after the other", async () => {
        const user = userEvent.setup();
        render(<App host={{ ...createFakeHost(), loadEnvironment: () => Promise.resolve(null) }} locale="de" />);
        expect(screen.getByRole("button", { name: /^Formular/ })).toBeDisabled();
        await user.type(await screen.findByRole("searchbox", { name: "Solution suchen" }), "CMDKIT");
        expect(screen.queryByRole("button", { name: /Default Solution/ })).toBeNull();
        await user.click(screen.getByRole("button", { name: /^cmdkit_lab/ }));
        await user.type(await screen.findByRole("searchbox", { name: "Tabelle suchen" }), "xyz");
        expect(screen.getByText("Nichts gefunden.")).toBeVisible();
        await user.clear(screen.getByRole("searchbox", { name: "Tabelle suchen" }));
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await user.click(screen.getByRole("button", { name: /^Hauptansicht/ }));
        expect(await screen.findByRole("article", { name: "V1" })).toBeVisible();
    });

    it("says so when a solution has no tables", async () => {
        const user = userEvent.setup();
        render(
            <App
                host={{ ...createFakeHost(), client: world(({ tables }) => (tables.solutioncomponents = [])), loadEnvironment: () => Promise.resolve(null) }}
                locale="de"
            />,
        );
        await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
        expect(await screen.findByText("Diese Solution enthält keine Tabellen.")).toBeVisible();
    });

    it("leads back to the choice of the table", async () => {
        const user = await open(/^Formular/);
        await user.click(screen.getByRole("button", { name: /^Command Lab cmdkit_lab/ }));
        expect(screen.getByRole("heading", { name: "Welche Buttons willst du ansehen?" })).toBeVisible();
    });
});

describe("the own buttons as chains", () => {
    it("opens the first button with its conditions and what a click does", async () => {
        await open(/^Formular/);
        expect(await screen.findByRole("article", { name: "Eins & <Zwei>" })).toBeVisible();
        const first = chain("Eins & <Zwei>");
        expect(within(first.getByRole("group", { name: "Gehört hierher" })).getByRole("button")).toHaveTextContent("Benutzer darf ändern");
        expect(within(first.getByRole("group", { name: "Gerade möglich" })).getByRole("button")).toHaveTextContent("canRunJavaScript, angenommen");
        expect(first.getByText("hello")).toBeVisible();
        expect(chain("Zwei").queryByRole("group")).toBeNull();
    });

    it("says for a closed chain why its button is missing", async () => {
        await open(/^Formular/);
        expect(await screen.findByRole("article", { name: "F1" })).toBeVisible();
        expect(chain("F1").getByRole("button", { name: "Erscheint, wenn: trifft nicht zu: Datensatz ist neu" })).toBeVisible();
        expect(chain("F2").getByText("gerade zu sehen")).toBeVisible();
    });

    it("counts the own buttons of every place and names the ones elsewhere", async () => {
        const client = world(({ tables }) =>
            tables.ribbondiffs!.push({
                ismanaged: false,
                entity: "cmdkit_lab",
                diffid: "x",
                rdx: '<CustomAction Id="x" Location="Somewhere.Else._children"><CommandUIDefinition><Button Id="x.Button" LabelText="Verirrt" /></CommandUIDefinition></CustomAction>',
            }),
        );
        await open(/^Formular/, client);
        expect(await screen.findByRole("button", { name: /Formular\s*18 eigene/ })).toBeVisible();
        expect(screen.getByRole("button", { name: /Hauptansicht\s*9 eigene/ })).toBeVisible();
        expect(region("Ort nicht bekannt").getByText("Verirrt")).toBeVisible();
    });

    it("warns when Dataverse has a button that the app does not have", async () => {
        const client = world(({ tables }) => {
            const action = tables.ribbondiffs!.find((row) => row.diffid === "cmdkit.lab.R2.CustomAction")!;
            action.rdx = String(action.rdx).replace("cmdkit.lab.R2.Button", "cmdkit.lab.Late.Button");
        });
        const user = await open(/^Formular/, client);
        await findBar();
        await user.click(chain("Zwei").getByRole("button", { name: /fehlt in der App/ }));
        expect(details().getByText(/die App hat ihn nicht/)).toBeVisible();
    });
});

describe("the preview", () => {
    it("follows the situation", async () => {
        const user = await open(/^Formular/);
        await findBar();
        expect(barLabels()).toContain("Deactivate");
        expect(barLabels()).not.toContain("F1");
        await user.click(preview().getByRole("button", { name: "Neuer Datensatz" }));
        expect(barLabels()).toContain("F1");
        expect(barLabels()).not.toContain("Deactivate");
        expect(chain("F1").getByText("gerade zu sehen")).toBeVisible();
    });

    it("explains why a button disappears as soon as a row is selected", async () => {
        const user = await open(/^Hauptansicht/);
        await findBar();
        expect(barLabels()).toContain("V1");
        expect(chain("V1").getByText("Nur ohne markierte Zeile")).toBeVisible();
        await user.click(preview().getByRole("button", { name: "1 Zeile" }));
        expect(barLabels()).not.toContain("V1");
        expect(preview().getByRole("button", { name: "V1 keine Regel zur Auswahl" })).toBeVisible();
    });

    it("selects the chain of a clicked button", async () => {
        const user = await open(/^Formular/);
        await findBar();
        await user.click(bar().getByRole("button", { name: "F2" }));
        expect(chain("F2").getByRole("group", { name: "Gerade möglich" })).toBeVisible();
        expect(details().getByRole("heading", { name: "F2" })).toBeVisible();
    });

    it("brings the chain of a clicked button into sight, also when it grows", async () => {
        const user = await open(/^Formular/);
        const seen = vi.spyOn(Element.prototype, "scrollIntoView");
        /** The card of the button comes last, so that a chain taller than the board shows its start. */
        const whole = () => [screen.getByRole("article", { name: "Drei" }), chain("Drei").getByRole("button", { name: /^Drei/ })];
        await user.click(await preview().findByRole("button", { name: /^Drei/ }));
        expect(seen.mock.contexts).toEqual(whole());
        // It grows with every condition.
        seen.mockClear();
        await user.click(screen.getByRole("button", { name: "Bedingung hinzufügen" }));
        await user.click(within(details().getByRole("region", { name: "Neu" })).getByRole("button", { name: /^Formularstatus/ }));
        expect(seen.mock.contexts).toEqual(whole());
        seen.mockRestore();
    });

    it("lets the user play through a script that says no", async () => {
        const user = await open(/^Formular/);
        await findBar();
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ }));
        expect(details().getByText("cmdkit.canRun")).toBeVisible();
        await user.click(details().getByRole("button", { name: "Trifft nicht zu" }));
        expect(barLabels()).not.toContain("Eins & <Zwei>");
        expect(chain("Eins & <Zwei>").getByText("gerade nicht zu sehen")).toBeVisible();
        await user.click(details().getByRole("button", { name: "Trifft zu" }));
        expect(barLabels()).toContain("Eins & <Zwei>");
    });

    it("says which other own buttons a condition also decides about", async () => {
        const client = world((changed) => replaceIn(changed, "ribboncommands", "cmdkit.lab.R2.Command", "cmdkit.lab.R2.Enable", "cmdkit.lab.R1.Enable"));
        const user = await open(/^Formular/, client);
        await screen.findByRole("article", { name: "Zwei" });
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ }));
        expect(details().getByText("Wird auch von Zwei benutzt.")).toBeVisible();
    });

    it("keeps every assumption the user has changed", async () => {
        const user = await open(/^Formular/);
        await findBar();
        await user.click(chain("Eins & <Zwei>").getByRole("button", { name: /^canRun/ }));
        await user.click(details().getByRole("button", { name: "Trifft nicht zu" }));
        await user.click(bar().getByRole("button", { name: "Zwei" }));
        await user.click(chain("Zwei").getByRole("button", { name: /^canRun/ }));
        await user.click(details().getByRole("button", { name: "Trifft nicht zu" }));
        expect(barLabels()).not.toContain("Eins & <Zwei>");
        expect(barLabels()).not.toContain("Zwei");
    });

    it("explains a button nobody here made, too", async () => {
        const user = await open(/^Formular/);
        const others = await screen.findByRole("region", { name: "Andere Buttons" });
        expect(within(others).queryByRole("button", { name: "Zwei" })).toBeNull();
        await user.click(within(others).getByText(/nicht zu sehen$/));
        await user.click(within(others).getByRole("button", { name: "Activate" }));
        expect(details().getByText("Nicht zu sehen, weil: trifft nicht zu: Datensatz ist inaktiv")).toBeVisible();
    });
});

describe("an own menu", () => {
    it("says that a click opens it, and is followed by its entries", async () => {
        const client = world((changed) =>
            replaceIn(
                changed,
                "ribbondiffs",
                "cmdkit.lab.F2.CustomAction",
                "</CommandUIDefinition>",
                '<FlyoutAnchor Id="a.Menu" LabelText="Drucken"><Menu Id="m"><MenuSection Id="s"><Controls Id="c"><Button Id="a.Entry" LabelText="Rechnung" Command="cmdkit.lab.R1.Command" /></Controls></MenuSection></Menu></FlyoutAnchor></CommandUIDefinition>',
            ),
        );
        await open(/^Formular/, client);
        expect(await screen.findByRole("article", { name: "Drucken" })).toBeVisible();
        expect(chain("Drucken").getByText("Öffnet ein Menü")).toBeVisible();
        expect(chain("Drucken").getByText("1 Eintrag")).toBeVisible();
        const chains = screen.getAllByRole("article").map((each) => each.getAttribute("aria-label"));
        expect(chains.slice(chains.indexOf("Drucken"))[1]).toBe("Rechnung");
        expect(chain("Drucken").queryByText("Macht nichts")).toBeNull();
    });
});

describe("rules and commands only the bar explains", () => {
    /** V1 runs a command of Microsoft, V2 uses one of Microsoft's rules. Both ask for a selected row. */
    const foreign = world((changed) => {
        replaceIn(changed, "ribbondiffs", "cmdkit.lab.V1.CustomAction", "cmdkit.lab.V1.Command", "Mscrm.DeleteSelectedRecord");
        replaceIn(changed, "ribboncommands", "cmdkit.lab.V2.Command", "cmdkit.lab.V2.Enable", "Mscrm.SelectionCountAtLeastOne");
    });
    const failing: DataverseClient = {
        getJson: (url) => (url.startsWith("GetClientMetadata") ? Promise.reject(new Error("gone")) : foreign.getJson(url)),
    };

    it.each([
        ["loads", () => createGatedClient(foreign), "Leiste lädt"],
        ["has failed", () => createGatedClient(failing), "nicht bekannt"],
    ])("claims nothing about them while the bar %s", async (_when, create, status) => {
        const { client, hold } = create();
        if (status === "Leiste lädt") hold("GetClientMetadata");
        const user = await open(/^Hauptansicht/, client);
        await screen.findByRole("article", { name: "V1" });
        for (const situation of ["Nichts ausgewählt", "1 Zeile"]) {
            await user.click(preview().getByRole("button", { name: situation }));
            for (const name of ["V1", "V2"]) {
                expect(await chain(name).findByText(status)).toBeVisible();
                expect(chain(name).queryByText(/Immer zu sehen|Alle treffen zu|keine Regel/)).toBeNull();
            }
        }
        expect(chain("V3").getByText("gerade zu sehen")).toBeVisible();
    });

    it("names a command it does not find in the own ribbon", async () => {
        await open(/^Hauptansicht/, foreign);
        await screen.findByRole("article", { name: "V1" });
        expect(chain("V1").getByText("Befehl von außerhalb")).toBeVisible();
        expect(chain("V1").getByText("Mscrm.DeleteSelectedRecord")).toBeVisible();
        expect(chain("V1").queryByText("Macht nichts")).toBeNull();
    });

    it("lets one condition that is not met settle it", async () => {
        const client = world((changed) =>
            replaceIn(changed, "ribboncommands", "cmdkit.lab.F1.Command", "</EnableRules>", '<EnableRule Id="Mscrm.Unheard" /></EnableRules>'),
        );
        await open(/^Formular/, client);
        await screen.findByRole("article", { name: "F1" });
        expect(chain("F1").getByText("gerade nicht zu sehen")).toBeVisible();
    });

    it("does not blame the user or a script for a rule nobody knows", async () => {
        const client = world((changed) => replaceIn(changed, "ribboncommands", "cmdkit.lab.F2.Command", "cmdkit.lab.F2.Enable", "Mscrm.Unheard"));
        const user = await open(/^Formular/, client);
        await findBar();
        expect(chain("F2").getByRole("button", { name: /Hängt von etwas ab, das das Tool nicht kennt/ })).toBeVisible();
        await user.click(chain("F2").getByRole("button", { name: /^F2/ }));
        await user.click(chain("F2").getByRole("button", { name: /^Mscrm.Unheard/ }));
        expect(details().getByText(/Was diese Regel verlangt/)).toBeVisible();
        expect(details().queryByText(/von einem Skript/)).toBeNull();
    });

    it("waits for the bar with a button that has no command, because the app does not take it", async () => {
        const changed = demoWorld();
        replaceIn(changed, "ribbondiffs", "cmdkit.lab.V1.CustomAction", 'Command="cmdkit.lab.V1.Command"', "");
        const { client, hold } = createGatedClient(createFakeDataverseClient(changed));
        hold("GetClientMetadata");
        await open(/^Hauptansicht/, client);
        await screen.findByRole("article", { name: "V1" });
        expect(chain("V1").getByText("Leiste lädt")).toBeVisible();
    });

    it("explains them once the bar is there", async () => {
        const user = await open(/^Hauptansicht/, foreign);
        await findBar();
        for (const name of ["V1", "V2"]) expect(chain(name).getByText("gerade nicht zu sehen")).toBeVisible();
        await user.click(preview().getByRole("button", { name: "1 Zeile" }));
        for (const name of ["V1", "V2"]) expect(chain(name).getByText("gerade zu sehen")).toBeVisible();
    });
});

describe("the icons of the buttons", () => {
    const source = (scope: ReturnType<typeof region>) => scope.getByRole("presentation").getAttribute("src");
    const barButton = (name: string) => within(bar().getByRole("button", { name }));

    it("come from the environment, in the bar, the list and the chain", async () => {
        await open(/^Formular/);
        await findBar();
        const save = "https://contoso.example/uclient/resources/images/Save.svg";
        expect(source(barButton("Save"))).toBe(save);
        expect(source(barButton("Zwei"))).toBe(save);
        expect(source(within(region("Eigene Buttons").getByRole("button", { name: "Zwei" })))).toBe(save);
        expect(source(within(chain("Zwei").getByRole("button", { name: /^Zwei/ })))).toBe(save);
        expect(source(barButton("New"))).toMatch(/\/Add\.svg$/);
    });

    it("are a web resource, a character of the app's font or the puzzle piece, like in the app", async () => {
        await open(/^Formular/);
        await findBar();
        expect(await barButton("Drei").findByRole("presentation")).toHaveAttribute("src", expect.stringMatching(/^data:image\/svg\+xml;base64,/));
        expect(bar().getByRole("button", { name: "F2" })).toHaveTextContent("\uEFFEF2");
        expect(source(barButton("F5"))).toMatch(/\/Puzzle\.svg$/);
    });

    it("are marked as missing, never replaced, when they cannot be loaded", async () => {
        const client = world(({ tables }) => (tables.webresourceset = []));
        await open(/^Formular/, client);
        await findBar();
        expect(await bar().findByRole("button", { name: /^Das Symbol ließ sich nicht laden\s*Drei$/ })).toBeVisible();
        fireEvent.error(barButton("Zwei").getByRole("presentation"));
        expect(bar().getByRole("button", { name: /^Das Symbol ließ sich nicht laden\s*Zwei$/ })).toBeVisible();
    });
});

describe("icons that cannot be loaded", () => {
    const lost = (name: string) => bar().findByRole("button", { name: new RegExp(`^Das Symbol ließ sich nicht laden\\s*${name}$`) });

    it("says so for the characters when the font is not allowed", async () => {
        vi.spyOn(FontFace.prototype, "load").mockRejectedValue(new Error("blocked"));
        await open(/^Formular/);
        await findBar();
        expect(await lost("F2")).toBeVisible();
        expect(bar().getByRole("button", { name: "Zwei" })).toBeVisible();
    });

    it("says so for Microsoft's images when the environment is not known", async () => {
        await open(/^Formular/, createFakeDataverseClient(), () => Promise.resolve(null));
        await findBar();
        for (const name of ["Zwei", "F2"]) expect(await lost(name)).toBeVisible();
    });

    it("says so for web resources when Dataverse refuses them", async () => {
        const fake = createFakeDataverseClient();
        await open(/^Formular/, {
            getJson: (url) => (url.startsWith("webresourceset") ? Promise.reject(new Error("503")) : fake.getJson(url)),
        });
        await findBar();
        expect(await lost("Drei")).toBeVisible();
    });
});

describe("what is wrong with a ribbon", () => {
    const list = () => within(screen.getByRole("navigation"));

    it("marks the button and says what is wrong", async () => {
        const user = await open(
            /^Formular/,
            world((changed) => {
                replaceIn(changed, "ribboncommands", "cmdkit.lab.R2.Command", "cmdkit.hello", "cmdkit.goodbye");
                replaceIn(changed, "ribbondiffs", "cmdkit.lab.R2.CustomAction", "<Button ", '<Button Nonsense="1" ');
            }),
        );
        await user.click(await list().findByRole("button", { name: /^Zwei\s*2 Probleme$/ }));
        expect(details().getByText("Das Attribut „Nonsense“ gibt es bei <Button> nicht.")).toBeVisible();
        expect(details().getByText("Die Funktion „cmdkit.goodbye“ gibt es in keinem Skript dieses Ribbons.")).toBeVisible();
        expect(list().getByRole("button", { name: "Eins & <Zwei>" })).toBeVisible();
    });

    it("marks a button that spells its command in another case, as the app allows", async () => {
        await open(
            /^Formular/,
            world((changed) => {
                replaceIn(changed, "ribbondiffs", "cmdkit.lab.R2.CustomAction", 'Command="cmdkit.lab.R2.Command"', 'Command="CMDKIT.lab.r2.command"');
                replaceIn(changed, "ribboncommands", "cmdkit.lab.R2.Command", "cmdkit.hello", "cmdkit.goodbye");
            }),
        );
        expect(await list().findByRole("button", { name: /^Zwei\s*1 Problem$/ })).toBeVisible();
    });

    it("marks every button that uses a broken rule", async () => {
        await open(
            /^Formular/,
            world((changed) => replaceIn(changed, "ribbonrules", "cmdkit.lab.R1.Enable", "cmdkit_/lab.js", "cmdkit_/gone.js")),
        );
        expect(await list().findByRole("button", { name: /^Eins & <Zwei>\s*1 Problem$/ })).toBeVisible();
    });

    it("names the changes without a button that are broken", async () => {
        const user = await open(
            /^Formular/,
            world((changed) => replaceIn(changed, "ribbondiffs", "cmdkit.lab.HideFlow", "SaveAndClose", "LongGone")),
        );
        await user.click(await list().findByText(/nicht als Kette gezeigt/));
        expect(await list().findByText("Den Ort oder Button „Mscrm.Form.cmdkit_lab.LongGone“ gibt es nicht.")).toBeVisible();
    });

    it("says that it is still checking", async () => {
        const { client, hold } = createGatedClient(createFakeDataverseClient());
        const release = hold("ribbontabtocommandmaps");
        await open(/^Formular/, client);
        expect(await list().findByText("Wird geprüft …")).toBeVisible();
        release();
        await waitFor(() => expect(list().queryByText("Wird geprüft …")).toBeNull());
    });

    it("says so when the check itself failed", async () => {
        const fake = createFakeDataverseClient();
        await open(/^Formular/, {
            getJson: (url) => (url.startsWith("ribbontabtocommandmaps") ? Promise.reject(new Error("503")) : fake.getJson(url)),
        });
        expect(await screen.findByRole("alert")).toHaveTextContent("Ob diese Buttons in Ordnung sind, ließ sich nicht prüfen.503");
        expect(chain("Zwei").getByRole("button", { name: /^Zwei/ })).toBeVisible();
    });
});

describe("an own button in a menu of Microsoft", () => {
    type Control = { Id: string; Menu?: { MenuSection: Array<{ Item: { Items: Control[] } }> } };
    /** Moves V3, which is fine with any number of rows, into the menu "Export to Excel", which is not. */
    const inMenu = world(({ bars }) => {
        const view = bars.HomePageGrid as {
            Ribbons: Array<{ Layout: { Tabs: { Tab: Array<{ Groups: { Group: Array<{ Controls: { Items: Control[] } }> } }> } } }>;
        };
        const groups = view.Ribbons[0]!.Layout.Tabs.Tab.flatMap((tab) => tab.Groups.Group.map((group) => group.Controls));
        const own = groups.flatMap((group) => group.Items).find((control) => control.Id.endsWith("cmdkit.lab.V3.Button"))!;
        for (const group of groups) group.Items = group.Items.filter((control) => control !== own);
        groups
            .flatMap((group) => group.Items)
            .find((control) => control.Id.endsWith(".ExportToExcel"))!
            .Menu!.MenuSection[0]!.Item.Items.push(own);
    });

    it("is as visible as its menu, under which it stands", async () => {
        const user = await open(/^Hauptansicht/, inMenu);
        await findBar();
        expect(chain("V3").getByText("gerade zu sehen")).toBeVisible();
        expect(chain("Export to Excel").getByText("Menü der App")).toBeVisible();
        expect(region("Eigene Buttons").getByRole("button", { name: /^V3\s*im Menü „Export to Excel“/ })).toBeVisible();
        await user.click(preview().getByRole("button", { name: "1 Zeile" }));
        expect(chain("V3").getByText("gerade nicht zu sehen")).toBeVisible();
        expect(preview().getByRole("button", { name: "V3 das Menü „Export to Excel“ ist nicht zu sehen" })).toBeVisible();
        await user.click(chain("V3").getByRole("button", { name: /^V3/ }));
        expect(chain("V3").getByText("das Menü „Export to Excel“ ist nicht zu sehen")).toBeVisible();
    });
});

describe("a button in a group of an installed solution", () => {
    const place = "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children";
    const installed = world((changed) => replaceIn(changed, "ribbondiffs", "cmdkit.lab.V1.CustomAction", place, "vendor.Group.Controls._children"));

    it("gets its chain where the bar shows it", async () => {
        await open(/^Hauptansicht/, installed);
        await findBar();
        expect(chain("V1").getByText("gerade zu sehen")).toBeVisible();
        expect(screen.getByRole("button", { name: /Hauptansicht\s*9 eigene/ })).toBeVisible();
        expect(screen.queryByRole("region", { name: "Ort nicht bekannt" })).toBeNull();
    });

    it("stands with the ones whose place is not known until then", async () => {
        await open(/^Formular/, installed);
        await findBar();
        expect(region("Ort nicht bekannt").getByText("V1")).toBeVisible();
    });
});

describe("everything else the own ribbon changes", () => {
    it("lists hidden buttons and replaced commands of Microsoft", async () => {
        const client = world(({ tables }) =>
            tables.ribboncommands!.push({
                ismanaged: false,
                entity: "cmdkit_lab",
                command: "Mscrm.SavePrimary",
                commanddefinition:
                    '<CommandDefinition Id="Mscrm.SavePrimary"><EnableRules /><DisplayRules /><Actions><JavaScriptFunction FunctionName="cmdkit.hello" Library="$webresource:cmdkit_/lab.js" /></Actions></CommandDefinition>',
            }),
        );
        const user = await open(/^Formular/, client);
        const changes = within(await screen.findByRole("region", { name: "Weitere Änderungen" }));
        await user.click(await changes.findByText("1 nicht als Kette gezeigt"));
        expect(changes.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Mscrm.SavePrimaryCommand"]);
        // The hidden one stands among the other buttons of the bar.
        expect(region("Andere Buttons").getByRole("button", { name: /^Save & Close\s*aus$/ })).toBeVisible();
    });
});

describe("a condition made of several rules", () => {
    const form = (state: string) => `<FormStateRule State="${state}" />`;
    const either = (...groups: string[]) => `<OrRule>${groups.map((group) => `<Or>${group}</Or>`).join("")}</OrRule>`;
    const name = '<ValueRule Field="x" Value="1" />';
    const nested = `<OrRule InvertResult="true"><Or>${form("Create")}</Or><Or>${name}</Or></OrRule>`;

    it.each([
        ["an either-or among others", either(form("Create"), name) + form("Disabled"), "(Datensatz ist neu oder x ist „1“) und Datensatz ist inaktiv"],
        ["several inside an either-or", either(form("Create"), name + form("Disabled")), "Datensatz ist neu oder (x ist „1“ und Datensatz ist inaktiv)"],
        ["the opposite of an either-or", nested, "Nicht: (Datensatz ist neu oder x ist „1“)"],
        ["the opposite among others", '<FormStateRule State="Disabled" InvertResult="true" />' + name, "(Nicht: Datensatz ist inaktiv) und x ist „1“"],
        ["an either-or without a choice", "<OrRule />", "Trifft nie zu"],
    ])("reads without doubt: %s", async (_what, rules, text) => {
        const client = world(({ tables }) => {
            tables.ribbonrules!.find((row) => row.ruleid === "cmdkit.lab.F1.Enable")!.ruledefinition =
                `<EnableRule Id="cmdkit.lab.F1.Enable">${rules}</EnableRule>`;
        });
        const user = await open(/^Formular/, client);
        await screen.findByRole("article", { name: "F1" });
        await user.click(chain("F1").getByRole("button", { name: /^F1/ }));
        expect(chain("F1").getByText(text)).toBeVisible();
    });
});

describe("while loading and when something fails", () => {
    it.each(["loads", "has failed"])("says nothing about own buttons while the own ribbon %s", async (when) => {
        const { client, hold } = createGatedClient(createFakeDataverseClient());
        if (when === "loads") hold("ribbonrules");
        const user = await open(/^Formular/, {
            getJson: (url) => (when === "has failed" && url.startsWith("ribbonrules") ? Promise.reject(new Error("503")) : client.getJson(url)),
        });
        await findBar();
        expect(screen.queryByText(/eigene|deiner Buttons|Andere Buttons/i)).toBeNull();
        await user.click(bar().getByRole("button", { name: "Zwei" }));
        expect(details().queryByText(/Ribbon dieser Tabelle/)).toBeNull();
    });

    it("does not call a button missing while a remembered bar is read again", async () => {
        const changed = demoWorld();
        const { client, hold } = createGatedClient(createFakeDataverseClient(changed));
        const user = await open(/^Formular/, client);
        await findBar();
        replaceIn(changed, "ribbondiffs", "cmdkit.lab.R2.CustomAction", "cmdkit.lab.R2.Button", "cmdkit.lab.Late.Button");
        const release = hold("GetClientMetadata");
        await user.click(screen.getByRole("button", { name: /^Command Lab cmdkit_lab/ }));
        await user.click(screen.getByRole("button", { name: /^Formular/ }));
        await screen.findByRole("article", { name: "Zwei" });
        expect(preview().getByRole("status")).toHaveTextContent("Wird aktualisiert …");
        expect(chain("Zwei").getByText("Leiste lädt")).toBeVisible();
        release();
        expect(await chain("Zwei").findByText("fehlt in der App")).toBeVisible();
        expect(chain("Zwei").queryByText(/Immer zu sehen|Alle treffen zu/)).toBeNull();
    });

    it("works without the name of the environment", async () => {
        render(<App host={{ ...createFakeHost(), loadEnvironment: () => Promise.reject(new Error("no connection")) }} locale="de" />);
        expect(await screen.findByRole("button", { name: /^cmdkit_lab/ })).toBeVisible();
    });

    it("keeps the own buttons while the bar is tried again", async () => {
        const { client, hold } = createGatedClient(createFakeDataverseClient());
        let broken = true;
        const user = await open(/^Formular/, {
            getJson: (url) => (broken && url.startsWith("GetClientMetadata") ? Promise.reject(new Error("gone")) : client.getJson(url)),
        });
        await screen.findByRole("alert");
        broken = false;
        const release = hold("GetClientMetadata");
        await user.click(screen.getByRole("button", { name: "Nochmal versuchen" }));
        expect(screen.getByRole("article", { name: "Eins & <Zwei>" })).toBeVisible();
        release();
        expect(await findBar()).toBeVisible();
    });

    it("shows the own buttons before the bar is there", async () => {
        const { client, hold } = createGatedClient(createFakeDataverseClient());
        const release = hold("GetClientMetadata");
        await open(/^Formular/, client);
        expect(await screen.findByRole("article", { name: "Eins & <Zwei>" })).toBeVisible();
        expect(preview().getByRole("status")).toHaveTextContent("Lädt …");
        release();
        expect(await findBar()).toBeVisible();
    });

    it("says in the user's language that a part of the ribbon cannot be read", async () => {
        const client = world((changed) => replaceIn(changed, "ribbondiffs", "cmdkit.lab.F2.CustomAction", "</CustomAction>", ""));
        await open(/^Formular/, client);
        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent("Ein Teil dieses Ribbons ist nicht lesbar.");
        expect(alert).toHaveTextContent("cmdkit.lab.F2.CustomAction");
    });

    it("names the error and tries again on request", async () => {
        const fake = createFakeDataverseClient();
        let broken = true;
        const client: DataverseClient = {
            getJson: (url) => (broken && url.startsWith("ribbonrules") ? Promise.reject(new Error("503 Service Unavailable")) : fake.getJson(url)),
        };
        const user = await open(/^Formular/, client);
        expect(await screen.findByRole("alert")).toHaveTextContent("503 Service Unavailable");
        broken = false;
        await user.click(screen.getByRole("button", { name: "Nochmal versuchen" }));
        expect(await screen.findByRole("article", { name: "Eins & <Zwei>" })).toBeVisible();
    });
});
