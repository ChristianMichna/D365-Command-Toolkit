import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, details, field, openWindow, type, undo } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const chain = (name: string) => within(screen.getByRole("article", { name }));
const conditions = (name: string) => within(chain(name).getByRole("group", { name: "Erscheint, wenn" }));
const choice = (group: string, name: string) => within(details().getByRole("group", { name: group })).getByRole("button", { name });
const situation = (name: string) => screen.getByRole("button", { name });
const click = (user: User, name: string | RegExp) => user.click(details().getByRole("button", { name }));

async function addCondition(user: User, button: string, kind: RegExp) {
    await user.click(conditions(button).getByRole("button", { name: "Bedingung hinzufügen" }));
    await user.click(within(details().getByRole("region", { name: "Neu" })).getByRole("button", { name: kind }));
}

describe("a new condition", () => {
    it("is not mixed up with those of other buttons, which only wait to be taken over", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        const offers = conditions("V1").getByRole("group", { name: "Von anderen Buttons übernehmen:" });
        await user.click(within(offers).getByRole("button", { name: /^canRun/ }));
        expect(conditions("V1").queryByRole("group", { name: "Von anderen Buttons übernehmen:" })).toBeNull();
        expect(within(conditions("V1").getByRole("group", { name: "Gerade möglich" })).getByRole("button", { name: /^canRun/ })).toBeVisible();
    });

    it("on a form asks for the state of the record, and the preview goes by it at once", async () => {
        const { user } = await openWindow(/^Formular/);
        await addCondition(user, "Eins & <Zwei>", /^Formularstatus/);
        expect(screen.getByRole("complementary", { name: "Details" })).toHaveFocus();
        // Also an inactive record is saved.
        expect(choice("Formularstatus", "Datensatz ist gespeichert")).toHaveAttribute("aria-pressed", "true");
        await user.click(situation("Inaktiver Datensatz"));
        expect(bar()).toContain("Eins & <Zwei>");
        await user.click(choice("Formularstatus", "Datensatz ist neu"));
        expect(details().getByRole("heading", { name: "Datensatz ist neu" })).toBeVisible();
        expect(conditions("Eins & <Zwei>").getByRole("button", { name: /^Datensatz ist neu/ })).toHaveAttribute("aria-pressed", "true");
        expect(bar()).not.toContain("Eins & <Zwei>");
        await user.click(situation("Neuer Datensatz"));
        expect(bar()).toContain("Eins & <Zwei>");
        // Another one about the same thing would only contradict it.
        await addCondition(user, "Eins & <Zwei>", /^Formularstatus/);
        expect(conditions("Eins & <Zwei>").getAllByRole("button", { name: /^Datensatz ist/ })).toHaveLength(1);
        expect(choice("Formularstatus", "Datensatz ist neu")).toHaveAttribute("aria-pressed", "true");
        await user.click(undo());
        await user.click(undo());
        expect(conditions("Eins & <Zwei>").queryByRole("button", { name: /^Datensatz ist/ })).toBeNull();
    });

    it("in a view asks how many rows are selected, also in numbers of the user's own", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: /^V1/ }));
        await addCondition(user, "V1", /^Auswahl/);
        expect(details().getByRole("heading", { name: "Genau 1 Zeile ausgewählt" })).toBeVisible();
        await user.click(choice("Ausgewählte Zeilen", "Mindestens 1 Zeile ausgewählt"));
        expect(field("Höchstens")).toHaveValue("");
        await type(user, "Höchstens", "3{Enter}");
        expect(details().getByRole("heading", { name: "1 bis 3 Zeilen ausgewählt" })).toBeVisible();
        // The least never stands above the most, and what is no number is not taken over.
        await type(user, "Mindestens", "5{Enter}");
        expect(details().getByRole("heading", { name: "Genau 5 Zeilen ausgewählt" })).toBeVisible();
        await type(user, "Höchstens", "2{Enter}");
        expect(details().getByRole("heading", { name: "Genau 2 Zeilen ausgewählt" })).toBeVisible();
        await type(user, "Höchstens", "viele{Enter}");
        expect(field("Höchstens")).toHaveValue("2");
    });

    it("can ask for the value of a column, by the names of the environment", async () => {
        const { user } = await openWindow(/^Formular/);
        const pickRow = async (list: string, name: RegExp) => {
            const shown = details().queryByRole("region", { name: list }) ?? details().getByRole("group", { name: list });
            await user.click(await within(shown).findByRole("button", { name }));
        };
        await addCondition(user, "Eins & <Zwei>", /^Spaltenwert/);
        // Nothing is there before the user has chosen both.
        await pickRow("Spalte", /^Kind/);
        expect(conditions("Eins & <Zwei>").queryByRole("button", { name: /^Kind/ })).toBeNull();
        await pickRow("ist gleich", /^Big/);
        expect(details().getByRole("heading", { name: "Kind ist „Big“" })).toBeVisible();
        expect(conditions("Eins & <Zwei>").getByRole("button", { name: /^Kind ist „Big“\s*Spaltenwert/ })).toBeVisible();
        await pickRow("ist gleich", /^Small/);
        expect(details().getByRole("heading", { name: "Kind ist „Small“" })).toBeVisible();

        // Another value of the same column would contradict it, another column adds up.
        await addCondition(user, "Eins & <Zwei>", /^Spaltenwert/);
        await pickRow("Spalte", /^Kind/);
        await pickRow("ist gleich", /^Big/);
        await addCondition(user, "Eins & <Zwei>", /^Spaltenwert/);
        await pickRow("Spalte", /^Name/);
        await type(user, "ist gleich", "Contoso{Enter}");
        const asked = conditions("Eins & <Zwei>").getAllByRole("button", { name: /Spaltenwert/ });
        expect(asked.map((each) => each.textContent)).toEqual([expect.stringMatching(/^Kind ist „Big“/), expect.stringMatching(/^Name ist „Contoso“/)]);

        await click(user, "Andere Spalte");
        await pickRow("Spalte", /^Status\s*statecode/);
        await pickRow("ist gleich", /^Active/);
        expect(details().getByRole("heading", { name: "Status ist „Active“" })).toBeVisible();
    });

    it("says when the columns do not load, and tries again", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            for (const path of Object.keys(world.tables)) if (path.includes("Picklist")) Reflect.deleteProperty(world.tables, path);
        });
        await addCondition(user, "Eins & <Zwei>", /^Spaltenwert/);
        expect(within(await details().findByRole("alert")).getByRole("button", { name: "Nochmal versuchen" })).toBeVisible();
    });

    it("can ask for a privilege of the user, for each one once", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: /^Zwei/ }));
        await addCondition(user, "Zwei", /^Recht/);
        await user.click(choice("Benutzer darf", "löschen"));
        await addCondition(user, "Zwei", /^Recht/);
        expect(conditions("Zwei").getByRole("button", { name: /^Benutzer darf löschen.*Recht auf cmdkit_lab/ })).toBeVisible();
        await addCondition(user, "Zwei", /^Recht/);
        expect(conditions("Zwei").getAllByRole("button", { name: /^Benutzer darf ändern.*Recht auf cmdkit_lab/ })).toHaveLength(1);
    });
});

describe("a condition other buttons have too", () => {
    const share = async (user: User) => {
        await addCondition(user, "Eins & <Zwei>", /^Formularstatus/);
        await user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: /^Zwei/ }));
        await user.click(conditions("Zwei").getByRole("button", { name: "Bedingung hinzufügen" }));
        await user.click(
            within(details().getByRole("region", { name: "Von deinen Buttons" })).getByRole("button", { name: /^Datensatz ist gespeichert\s*Formularstatus/ }),
        );
        await user.click(conditions("Zwei").getByRole("button", { name: /^Datensatz ist gespeichert\s*Formularstatus/ }));
        expect(details().getByText("Wird auch von Eins & <Zwei> benutzt.")).toBeVisible();
    };
    const openFirst = async (user: User) => {
        await user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: /^Eins/ }));
        return conditions("Eins & <Zwei>");
    };

    it("only changes for this one", async () => {
        const { user } = await openWindow(/^Formular/);
        await share(user);
        expect(choice("Änderung gilt für", "Nur diesen Button")).toHaveAttribute("aria-pressed", "true");
        // What is chosen already changes nothing, so the buttons go on sharing it.
        await click(user, "Datensatz ist gespeichert");
        expect(choice("Änderung gilt für", "Nur diesen Button")).toBeVisible();
        await click(user, "Datensatz ist neu");
        expect(details().getByRole("heading", { name: "Datensatz ist neu" })).toBeVisible();
        expect(choice("Formularstatus", "Datensatz ist neu")).toHaveFocus();
        expect(details().queryByRole("group", { name: "Änderung gilt für" })).toBeNull();
        expect((await openFirst(user)).getByRole("button", { name: /^Datensatz ist gespeichert\s*Formularstatus/ })).toBeVisible();
    });

    it("waits with a number until the user has said for whom", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        const open = (name: string) =>
            user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: new RegExp(`^${name}`) }));
        await open("V1");
        await addCondition(user, "V1", /^Auswahl/);
        await type(user, "Höchstens", "7{Enter}");
        await open("V2");
        await user.click(conditions("V2").getByRole("button", { name: "Bedingung hinzufügen" }));
        await user.click(within(details().getByRole("region", { name: "Von deinen Buttons" })).getByRole("button", { name: /^1 bis 7 Zeilen/ }));
        await user.click(conditions("V2").getByRole("button", { name: /^1 bis 7 Zeilen/ }));
        await type(user, "Höchstens", "4");
        await click(user, /^Alle \d+ Buttons/);
        await user.keyboard("{Enter}");
        await open("V1");
        expect(conditions("V1").getByRole("button", { name: /^1 bis 4 Zeilen/ })).toBeVisible();
    });

    it("changes for all when the user says so", async () => {
        const { user } = await openWindow(/^Formular/);
        await share(user);
        await click(user, "Alle 2 Buttons");
        await click(user, "Datensatz ist neu");
        await click(user, "Datensatz ist inaktiv");
        expect((await openFirst(user)).getByRole("button", { name: /^Datensatz ist inaktiv/ })).toBeVisible();
    });
});
