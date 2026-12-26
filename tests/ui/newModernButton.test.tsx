import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { addClassic, bar, choice, details, field, openWindow, type } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const [LAB_APP, SALES] = demoWorld().tables.appmodules!.map(({ name }) => String(name)) as [string, string];

const own = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const chain = (name: string) => within(screen.getByRole("article", { name }));
const click = async (user: User, scope: Pick<typeof screen, "findByRole">, name: string | RegExp) => user.click(await scope.findByRole("button", { name }));
const rowIn = ({ tables }: FakeWorld, label: string) => tables.appactions!.find(({ buttonlabeltext }) => buttonlabeltext === label)!;
/** The apps the user can choose from, and the chosen one. */
const apps = () => {
    const offered = within(details().getByRole("group", { name: "Zu sehen in" })).getAllByRole("button");
    return { names: offered.map(({ textContent }) => textContent), chosen: offered.find((each) => each.ariaPressed === "true")?.textContent };
};

/** Two apps have the table. */
const inBothApps = ({ tables }: FakeWorld) => {
    const sales = tables.appmodules!.find(({ name }) => name === SALES)!;
    tables.appmodulecomponents!.push({ ...tables.appmodulecomponents![0], _appmoduleidunique_value: sales.appmoduleidunique });
};

async function add(user: User, what: "Neuer Button" | "Neues Menü", label: string) {
    await click(user, own(), what);
    await user.keyboard(`${label}{Enter}`);
}
async function calls(user: User, label: string) {
    await click(user, chain(label), /Aktion wählen/);
    await click(user, details(), "cmdkit_/lab.js");
    await click(user, details(), "cmdkit.hello");
    await click(user, details(), "Fertig");
}
async function publishes(user: User) {
    await click(user, screen, /^Veröffentlichen/);
    await click(user, screen, "In Contoso veröffentlichen");
    expect(await screen.findByRole("heading", { level: 1, name: /^Angekommen/ })).toBeVisible();
    await click(user, screen, "Weiterarbeiten");
}

describe("a new button", () => {
    it("is a modern one without a question, and comes after the picked one", async () => {
        const { user } = await openWindow(/^Formular/);
        await add(user, "Neuer Button", "Freigeben");
        expect(own().getByRole("button", { name: /^Freigeben\s*modern\s*neu/ })).toBeVisible();
        expect(bar()[bar().indexOf("Eins & <Zwei>") + 1]).toBe("Freigeben");
    });

    it("shows in one app when the user wants that, which nobody can change once it is published", async () => {
        const { user, world } = await openWindow(/^Formular/, inBothApps);
        await add(user, "Neuer Button", "Freigeben");
        await details().findByRole("button", { name: `Nur ${SALES}` });
        expect(apps()).toEqual({ names: ["Jeder App", `Nur ${LAB_APP}`, `Nur ${SALES}`], chosen: "Jeder App" });
        await click(user, details(), `Nur ${LAB_APP}`);
        await click(user, details(), `Nur ${SALES}`);
        expect(apps().chosen).toBe(`Nur ${SALES}`);
        await calls(user, "Freigeben");
        await click(user, screen, /^Veröffentlichen/);
        // Nobody can change it afterwards, so the last look before names it.
        expect(await screen.findByText(`Neu, nur in ${SALES}`)).toBeVisible();
        await click(user, screen, "Zurück zum Entwurf");
        await publishes(user);
        expect(rowIn(world, "Freigeben").AppModuleId).toMatchObject({ name: SALES });
        await click(user, own(), /^Freigeben/);
        expect(details().getByText(`Ein moderner Button. Nur die App „${SALES}“ zeigt ihn.`)).toBeVisible();
        expect(details().queryByRole("group", { name: "Zu sehen in" })).toBeNull();
    });

    it("has its name in every language until it is published, however often the user changes it", async () => {
        const { user } = await openWindow(/^Formular/, (world) => Object.assign(world, { languages: [1033, 1031], userLanguage: 1031 }));
        await add(user, "Neuer Button", "Freigebne");
        await type(user, "Beschriftung", "Freigeben{Enter}");
        expect(details().getAllByText("Steht in allen Sprachen, auch nach einer Änderung.")).not.toHaveLength(0);
        await click(user, details(), "Sprachen einblenden");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Freigeben");
    });

    it("can go back to every app", async () => {
        const { user, world } = await openWindow(/^Formular/);
        await add(user, "Neuer Button", "Freigeben");
        await click(user, details(), `Nur ${LAB_APP}`);
        await click(user, details(), "Jeder App");
        await calls(user, "Freigeben");
        await publishes(user);
        expect(rowIn(world, "Freigeben").AppModuleId).toBeNull();
    });

    it("in a menu shows where the menu does, and keeps the menu from going to another app", async () => {
        const { user, world } = await openWindow(/^Formular/, inBothApps);
        await add(user, "Neues Menü", "Dokumente");
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Vertrag{Enter}");
        await click(user, details(), `Nur ${SALES}`);
        await click(user, own(), /^Dokumente/);
        await details().findByRole("button", { name: `Nur ${SALES}` });
        expect(apps().names).toEqual(["Jeder App", `Nur ${SALES}`]);
        await click(user, details(), `Nur ${SALES}`);
        await click(user, own(), /^Vertrag/);
        expect(details().getByText(`Ein moderner Button. Nur die App „${SALES}“ zeigt ihn.`)).toBeVisible();
        expect(details().queryByRole("group", { name: "Zu sehen in" })).toBeNull();
        await calls(user, "Vertrag");
        await publishes(user);
        expect(rowIn(world, "Dokumente").AppModuleId).toMatchObject({ name: SALES });
    });

    it("offers no app to an entry of a menu that has one, also while the menu is switched off", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            inBothApps(world);
            Object.assign(rowIn(world, "Modern D1"), { AppModuleId: world.tables.appmodules![0], isdisabled: true });
        });
        await click(user, own(), /^Modern D1/);
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Vertrag{Enter}");
        expect(details().getByText(`Ein moderner Button. Nur die App „${LAB_APP}“ zeigt ihn.`)).toBeVisible();
        expect(details().queryByRole("group", { name: "Zu sehen in" })).toBeNull();
    });

    it("in the menu of an installed solution promises no app before it is published", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            inBothApps(world);
            rowIn(world, "Modern D1").AppModuleId = world.tables.appmodules![0];
            for (const label of ["Modern D1", "Modern G1", "Modern K1", "Modern K2"]) rowIn(world, label).ismanaged = true;
        });
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), /^Modern D1|weitere/);
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), "Modern D1");
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Vertrag{Enter}");
        expect(details().getByText(`Ein moderner Button. Nur die App „${LAB_APP}“ zeigt ihn.`)).toBeVisible();
        await click(user, screen, /^Veröffentlichen/);
        expect(await screen.findByText("Neu")).toBeVisible();
        expect(screen.queryByText(/jeder App/)).toBeNull();
    });

    it("says for a subgrid that it does not show on the tab with related records", async () => {
        const { user } = await openWindow(/^Subgrid/);
        await add(user, "Neuer Button", "Freigeben");
        expect(details().getByText(/^Moderne Buttons für Subgrids stehen nicht in den Listen auf dem Tab „Verwandt“/)).toBeVisible();
    });

    it("can be a classic one for users who have switched that on, and modern comes first", async () => {
        const { user } = await openWindow(/^Formular/);
        await addClassic(user, "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(own().getByRole("button", { name: /^Freigeben\s*neu$/ })).toBeVisible();
        expect(details().queryByRole("group", { name: "Zu sehen in" })).toBeNull();
        await click(user, own(), "Neuer Button");
        const kinds = within(own().getByRole("group", { name: "Neuer Button" })).getAllByRole("button");
        expect(kinds.map((kind) => kind.textContent)).toEqual([expect.stringMatching(/^Modern/), expect.stringMatching(/^Klassisch/)]);
        await user.click(kinds[0]!);
        await user.keyboard("Ablehnen{Enter}");
        expect(own().getByRole("button", { name: /^Ablehnen\s*modern\s*neu/ })).toBeVisible();
    });

    it("is a classic one where the host cannot send modern ones", async () => {
        const { user } = await openWindow(/^Formular/, undefined, undefined, { transact: null });
        await add(user, "Neuer Button", "Freigeben");
        expect(own().getByRole("button", { name: /^Freigeben\s*neu$/ })).toBeVisible();
    });
});
