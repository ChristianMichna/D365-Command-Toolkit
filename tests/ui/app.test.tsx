import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseClient } from "../../src/core/ports";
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

async function open(place: RegExp, client: DataverseClient = createFakeDataverseClient()) {
    const user = userEvent.setup();
    render(<App client={client} loadEnvironment={() => Promise.resolve({ name: "Contoso", stage: "Dev" })} locale="de" />);
    await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
    await user.click(await screen.findByRole("button", { name: /^Command Lab/ }));
    await user.click(screen.getByRole("button", { name: place }));
    return user;
}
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
        render(<App client={createFakeDataverseClient()} loadEnvironment={() => Promise.resolve(null)} locale="de" />);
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
        render(<App client={world(({ tables }) => (tables.solutioncomponents = []))} loadEnvironment={() => Promise.resolve(null)} locale="de" />);
        await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
        expect(await screen.findByText("Diese Solution enthält keine Tabellen.")).toBeVisible();
    });

    it("leads back to the choice of the table", async () => {
        const user = await open(/^Formular/);
        await user.click(screen.getByRole("button", { name: /^Command Labcmdkit_lab/ }));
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
        expect(region("Außerhalb von Formular, Ansicht und Subgrid").getByText("Verirrt")).toBeVisible();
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
        await user.click(within(others).getByText(/nicht zu sehen$/));
        await user.click(within(others).getByRole("button", { name: "Activate" }));
        expect(details().getByText("Nicht zu sehen, weil: trifft nicht zu: Datensatz ist inaktiv")).toBeVisible();
    });
});

describe("an own menu", () => {
    it("says that a click opens it and names its entries", async () => {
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
        expect(chain("Drucken").getByText("Rechnung")).toBeVisible();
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

    it("explains them once the bar is there", async () => {
        const user = await open(/^Hauptansicht/, foreign);
        await findBar();
        for (const name of ["V1", "V2"]) expect(chain(name).getByText("gerade nicht zu sehen")).toBeVisible();
        await user.click(preview().getByRole("button", { name: "1 Zeile" }));
        for (const name of ["V1", "V2"]) expect(chain(name).getByText("gerade zu sehen")).toBeVisible();
    });
});

describe("while loading and when something fails", () => {
    it("works without the name of the environment", async () => {
        render(<App client={createFakeDataverseClient()} loadEnvironment={() => Promise.reject(new Error("no connection"))} locale="de" />);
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
