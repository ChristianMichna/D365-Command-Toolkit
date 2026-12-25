import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { details, openWindow, undo } from "../support/openWindow";

type Window = Awaited<ReturnType<typeof openWindow>>;

const svg = (name: string, isHidden = false) => ({
    name,
    webresourcetype: 11,
    ishidden: { Value: isHidden },
    content: btoa(`<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`),
});
const pictureOf = (name: string) => `data:image/svg+xml;base64,${svg(name).content}`;
/** The icons to choose from, by what stands below them. */
const offered = () =>
    within(details().getByRole("group", { name: "Symbole" }))
        .queryAllByRole("button")
        .map((button) => button.textContent.replace("?", ""));
/** The addresses of all pictures on the card of a button, and of those in the bar. */
const shownAt = (name: string) => {
    const places = [screen.getByRole("article", { name }), screen.getByRole("group", { name: "Leiste" })];
    return places.map((place) => [...place.querySelectorAll("img")].map((image) => image.getAttribute("src")));
};
async function openPicker(change?: Parameters<typeof openWindow>[1]): Promise<Window> {
    const window = await openWindow(/^Formular/, ({ tables, ...world }) => {
        tables.webresourceset!.push(svg("cmdkit_/approve.svg"), svg("aaa_/other.svg"), svg("aaa_/internal.svg", true));
        change?.({ tables, ...world });
    });
    await window.user.click(details().getByRole("button", { name: "Symbol ändern" }));
    return window;
}

describe("the icon of a button", () => {
    it("can be a picture of the environment, and is the real one everywhere", async () => {
        const { user } = await openPicker();
        await user.click(details().getByRole("button", { name: "Webressourcen" }));
        // Those of the solution come first, and what Microsoft hides is not offered.
        const own = await details().findByRole("button", { name: "approve" });
        expect(offered().at(-1)).toBe("other");
        expect(offered()).not.toContain("internal");
        await user.click(own);
        expect(own).toHaveAttribute("aria-pressed", "true");
        await vi.waitFor(() => shownAt("Eins & <Zwei>").forEach((pictures) => expect(pictures).toContain(pictureOf("cmdkit_/approve.svg"))));

        await user.click(details().getByRole("button", { name: "Fertig" }));
        expect(details().getByText("cmdkit_/approve.svg")).toBeVisible();
        await user.click(undo());
        for (const pictures of shownAt("Eins & <Zwei>")) expect(pictures).not.toContain(pictureOf("cmdkit_/approve.svg"));
        expect(details().getByText("Save")).toBeVisible();
    });

    it("can be one of Microsoft's, found by its name", async () => {
        const { user } = await openPicker();
        // The button has one of them, so they are open.
        expect(await details().findByRole("button", { name: "Save" })).toHaveAttribute("aria-pressed", "true");
        const search = details().getByRole("searchbox", { name: "Symbol suchen" });
        await user.type(search, "appoi");
        await user.click(details().getByRole("button", { name: "Appointment" }));
        for (const pictures of shownAt("Eins & <Zwei>")) expect(pictures.join()).toContain("/uclient/resources/images/Calendar.svg");
        await user.clear(search);
        await user.type(search, "Speichern");
        expect(details().getByText(/haben englische Namen/)).toBeVisible();
    });

    it("can be taken away, and then the app shows its puzzle piece", async () => {
        const { user } = await openPicker();
        await user.click(details().getByRole("button", { name: /^Ohne Symbol/ }));
        for (const pictures of shownAt("Eins & <Zwei>")) expect(pictures.join()).toContain("/uclient/resources/images/Puzzle.svg");
        await user.click(details().getByRole("button", { name: "Fertig" }));
        expect(details().getByText("Ohne Symbol")).toBeVisible();
    });

    it("offers each of Microsoft's pictures once, and none that nobody would see", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const button = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace('ModernImage="Save"', 'ModernImage="SendByEmail"');
        });
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        // Two names of one picture: choosing the other one would be a change nobody sees.
        const mail = details().getByRole("button", { name: "Mail" });
        expect(mail).toHaveAttribute("aria-pressed", "true");
        await user.click(mail);
        expect(undo()).toHaveAttribute("aria-disabled", "true");
        expect(offered()).toContain("Appointment");
        for (const name of ["NewAppointment", "SendByEmail", "Import", "More"]) expect(offered()).not.toContain(name);
    });

    it("counts an empty name as no icon", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const button = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace('ModernImage="Save"', 'ModernImage=""');
        });
        expect(details().getByText("Ohne Symbol")).toBeVisible();
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        expect(details().getByRole("button", { name: /^Ohne Symbol/ })).toHaveAttribute("aria-pressed", "true");
    });

    it("tells when the pictures cannot be loaded, and tries again", async () => {
        const { user, client } = await openWindow(/^Formular/);
        const getJson = client.getJson.bind(client);
        client.getJson = (url) => (url.includes("ishidden") ? Promise.reject(new Error("Timeout.")) : getJson(url));
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        await user.click(details().getByRole("button", { name: "Webressourcen" }));
        expect(await details().findByText(/Timeout\./)).toBeVisible();
        client.getJson = getJson;
        await user.click(details().getByRole("button", { name: "Nochmal versuchen" }));
        expect(await details().findByRole("button", { name: "star" })).toBeVisible();
    });
});
