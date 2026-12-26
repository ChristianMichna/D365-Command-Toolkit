/** Texts in the languages of the environment. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { addClassic, bar, board, choice, details, field, openWindow, type, undo } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const open = (user: User, name: RegExp) => user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name }));

/** With modern commands, the languages come with the ribbon. */
const withoutModern = ({ tables }: FakeWorld) => void (tables.appactions = []);

describe("the languages of a button", () => {
    it("are offered where the environment has several, and stay chosen from button to button", async () => {
        const { user } = await openWindow(/^Formular/);
        expect(await details().findByText("In dieser Umgebung gibt es auch: Deutsch.")).toBeVisible();
        expect(details().queryByRole("group", { name: "Sprache" })).toBeNull();
        await user.click(details().getByRole("button", { name: "Sprachen einblenden" }));
        expect(choice("Sprache", "Englisch")).toHaveAttribute("aria-pressed", "true");

        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Beschriftung")).toHaveValue("");
        expect(details().getByText(/Wer Deutsch eingestellt hat, sieht in der App womöglich nur einen technischen Namen/)).toBeVisible();
        await type(user, "Beschriftung", "Eins auf Deutsch");
        // The field stays while the text gets its languages.
        expect(field("Beschriftung")).toHaveFocus();
        await user.keyboard("{Enter}");
        expect(details().queryByText(/technischen Namen/)).toBeNull();
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");

        await user.click(choice("Sprache", "Deutsch"));
        await open(user, /^Zwei/);
        expect(choice("Sprache", "Deutsch")).toHaveAttribute("aria-pressed", "true");
    });

    it("of a new button say the same until the user translates them", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(await details().findByRole("button", { name: "Sprachen einblenden" }));
        await addClassic(user, "Neuer Button");
        await user.keyboard("Approve{Enter}");
        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Beschriftung")).toHaveValue("Approve");
        expect(details().getAllByText("Steht gerade in allen Sprachen.")).not.toHaveLength(0);
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Approve");
        // The user of the demo reads the app in English.
        expect(bar()).toContain("Approve");
        expect(board()).toContain("Approve");
    });

    it("cost nobody a tooltip while the user has not asked for them", async () => {
        const { user } = await openWindow(/^Formular/, (each) => {
            each.languages = [1033, 1031, 1036];
            const label = each.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;
            label.rdx = String(label.rdx).replace("</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>');
        });
        // The label has two of the three languages, the tooltip is one for all.
        expect(await details().findByText("In dieser Umgebung gibt es auch: Französisch.")).toBeVisible();
        expect(details().getAllByText("Steht in allen Sprachen, auch nach einer Änderung.")).toHaveLength(2);
        await type(user, "Tooltip", "Hilfe{Enter}");
        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Tooltip")).toHaveValue("Hilfe");
        expect(details().getAllByText("Steht in allen Sprachen, auch nach einer Änderung.")).toHaveLength(2);
    });

    it("come before the texts, so that no word ends up in two of them", async () => {
        let release = () => {};
        const { user } = await openWindow(/^Formular/, (world, hold) => {
            withoutModern(world);
            release = hold("RetrieveProvisionedLanguages");
        });
        expect(field("Beschriftung")).toBeVisible();
        await user.click(screen.getByRole("button", { name: "Einstellungen" }));
        await user.click(screen.getByRole("button", { name: /^Experte/ }));
        await user.click(screen.getByRole("button", { name: "Fertig" }));
        expect(details().queryByRole("textbox", { name: "Beschriftung" })).toBeNull();
        release();
        expect(await details().findByRole("textbox", { name: "Beschriftung" })).toHaveValue("Eins & <Zwei>");
        expect(choice("Sprache", "Englisch")).toHaveAttribute("aria-pressed", "true");
    });

    it("do not wait for the bar, so that no word ends up in two of them", async () => {
        const { user, hold, openAgain } = await openWindow(/^Formular/, (world) => {
            Object.assign(world, { languages: [1033, 1031], userLanguage: 1031 });
            const label = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;
            label.rdx = String(label.rdx).replace("</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>');
        });
        const release = hold("GetClientMetadata");
        await openAgain();
        await open(user, /^Eins/);
        expect(await details().findByRole("textbox", { name: "Beschriftung" })).toHaveValue("Eins");
        await type(user, "Beschriftung", "Freigeb");
        release();
        await screen.findByRole("group", { name: "Leiste" });
        await user.type(field("Beschriftung"), "en{Enter}");
        expect(field("Beschriftung")).toHaveValue("Freigeben");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    });

    it("say whether the tooltip goes along with the label", async () => {
        const hint = () => details().queryByText("Der Tooltip sagt dasselbe und ändert sich mit.");
        const { user } = await openWindow(/^Formular/, (world) => {
            const label = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R2.Label")!;
            label.rdx = String(label.rdx).replace("</Titles>", '<Title description="Zwei" languagecode="1031" /></Titles>');
        });
        expect(hint()).toBeVisible();
        // Somebody else still reads the same word here, so the tooltip for everybody stays.
        await open(user, /^Zwei/);
        expect(hint()).toBeNull();
        await type(user, "Beschriftung", "Two{Enter}");
        expect(field("Tooltip")).toHaveValue("Zwei");
    });

    it("keep their tooltips while the user begins one with a space", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            const rows = world.tables.ribbondiffs!;
            const button = rows.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace(/ToolTipTitle="[^"]*"/, 'ToolTipTitle="$LocLabels:cmdkit.lab.R2.Label"');
            const label = rows.find(({ diffid }) => diffid === "cmdkit.lab.R2.Label")!;
            label.rdx = String(label.rdx).replace("</Titles>", '<Title description="Alt" languagecode="1031" /></Titles>');
        });
        await user.click(choice("Sprache", "Deutsch"));
        await type(user, "Tooltip", " Hilfe{Enter}");
        expect(field("Tooltip")).toHaveValue(" Hilfe");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Tooltip")).toHaveValue("Zwei");
        await user.click(undo());
        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Tooltip")).toHaveValue("Alt");
    });

    it("can be loaded again, and until then a change is for everybody", async () => {
        const { user, world } = await openWindow(/^Formular/, (each) => {
            withoutModern(each);
            Reflect.deleteProperty(each, "languages");
        });
        await user.click(screen.getByRole("button", { name: "Einstellungen" }));
        await user.click(screen.getByRole("button", { name: /^Experte/ }));
        await user.click(screen.getByRole("button", { name: "Fertig" }));
        const problem = within(details().getByRole("alert"));
        await type(user, "Tooltip", "Hilfe{Enter}");
        world.languages = [1033, 1031];
        await user.click(problem.getByRole("button", { name: "Nochmal versuchen" }));
        await user.click(await details().findByRole("button", { name: "Deutsch" }));
        expect(field("Tooltip")).toHaveValue("Hilfe");
    });

    it("are no topic where there is only one", async () => {
        const { user } = await openWindow(/^Formular/, (world) => void (world.languages = [1033]));
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(details().queryByRole("button", { name: "Sprachen einblenden" })).toBeNull();
        await user.click(screen.getByRole("button", { name: "Einstellungen" }));
        await user.click(screen.getByRole("button", { name: /^Experte/ }));
        await user.click(screen.getByRole("button", { name: "Fertig" }));
        expect(details().getByText("In dieser Umgebung ist nur eine Sprache installiert.")).toBeVisible();
        expect(details().queryByRole("group", { name: "Sprache" })).toBeNull();
    });
});
