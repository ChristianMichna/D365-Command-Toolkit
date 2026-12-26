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
    const window = await openWindow(/^Formular/, ({ tables, ...world }, hold) => {
        tables.webresourceset!.push(svg("cmdkit_/approve.svg"), svg("aaa_/other.svg"), svg("aaa_/internal.svg", true));
        change?.({ tables, ...world }, hold);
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
        expect(offered().indexOf("other")).toBeGreaterThan(offered().indexOf("approve"));
        expect(offered()).not.toContain("internal");
        const order = offered();
        await user.click(own);
        expect(own).toHaveAttribute("aria-pressed", "true");
        // The tiles stay where they are.
        expect(offered()).toEqual(order);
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
        const none = details().getByRole("button", { name: /^Ohne Symbol/ });
        expect(none).toHaveAttribute("aria-pressed", "true");
        await user.click(none);
        expect(undo()).toHaveAttribute("aria-disabled", "true");
    });

    it("stays in sight when the list would not have it", async () => {
        await openWindow(/^Formular/, ({ tables }) => {
            const button = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace('ModernImage="Save"', 'ModernImage="$webresource:msdyn_/internal.svg"');
        }).then(({ user }) => user.click(details().getByRole("button", { name: "Symbol ändern" })));
        expect(await details().findByRole("button", { name: "internal" })).toHaveAttribute("aria-pressed", "true");
        expect(offered()[0]).toBe("internal");
    });

    it("can be found with the arrow keys, and one step leaves the list", async () => {
        const { user } = await openPicker();
        await user.click(details().getByRole("searchbox"));
        await user.tab();
        expect(details().getByRole("button", { name: "Save" })).toHaveFocus();
        const next = offered()[offered().indexOf("Save") + 1]!;
        await user.keyboard("{ArrowDown}{ArrowUp}{ArrowRight}{Enter}");
        expect(details().getByRole("button", { name: next })).toHaveAttribute("aria-pressed", "true");
        // Also from an icon before the chosen one.
        await user.keyboard("{ArrowUp}");
        await user.tab();
        expect(details().getByRole("button", { name: /^SVG hochladen/ })).toHaveFocus();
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

describe("the icon of a button of Microsoft", () => {
    const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));
    const pictureOfDelete = () =>
        within(screen.getByRole("group", { name: "Leiste" }))
            .getByRole("button", { name: "Delete" })
            .querySelector("img")?.src;

    it("can be another one, and the original again", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(others().getByRole("button", { name: "Delete" }));
        const before = pictureOfDelete();
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        // Its own icon is marked, and so is that it is the original.
        expect(await details().findByRole("button", { name: "Delete" })).toHaveAttribute("aria-pressed", "true");
        const original = details().getByRole("button", { name: "Original von Microsoft" });
        expect(original).toHaveAttribute("aria-pressed", "true");
        await user.click(details().getByRole("button", { name: "Appointment" }));
        expect(original).toHaveAttribute("aria-pressed", "false");
        expect(pictureOfDelete()).toContain("/uclient/resources/images/Calendar.svg");
        await user.click(details().getByRole("button", { name: "Fertig" }));
        expect(details().getByText("Appointment")).toBeVisible();
        // It is still one of Microsoft's.
        expect(others().getByRole("button", { name: "Delete" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.queryByRole("article", { name: "Delete" })).toBeNull();
        expect(screen.queryByRole("region", { name: "Weitere Änderungen" })).toBeNull();

        await user.click(screen.getByRole("button", { name: /^Veröffentlichen/ }));
        const [change] = within(screen.getByRole("navigation")).getAllByRole("button");
        expect(change).toHaveTextContent(/^DeleteAnderes Symbol$/);
        await user.click(screen.getByRole("button", { name: "Zurück zum Entwurf" }));

        await user.click(others().getByRole("button", { name: "Delete" }));
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        await user.click(details().getByRole("button", { name: "Original von Microsoft" }));
        expect(pictureOfDelete()).toBe(before);
        expect(screen.getByRole("button", { name: /^Veröffentlichen/ })).toBeDisabled();
    });

    it("can be a picture of the user", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(others().getByRole("button", { name: "Delete" }));
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        const content = '<svg xmlns="http://www.w3.org/2000/svg"><path /></svg>';
        await user.upload(details().getByLabelText("SVG hochladen"), new File([content], "bin.svg", { type: "image/svg+xml" }));
        expect(await details().findByRole("button", { name: "bin" })).toHaveAttribute("aria-pressed", "true");
        await vi.waitFor(() => expect(pictureOfDelete()).toBe(`data:image/svg+xml;base64,${btoa(content)}`));
    });

    it("stays when the button is a menu or belongs to another bar, and the window says why", async () => {
        const { user } = await openWindow(/^Subgrid/);
        await user.click(others().getByRole("button", { name: /^Export Command Lab\s*Menü/ }));
        expect(details().getByText("Das Symbol eines Menüs von Microsoft lässt sich nicht ändern.")).toBeVisible();
        await user.click(others().getAllByRole("button", { name: "Static Worksheet" })[0]!);
        expect(details().getByText("Dieser Button gehört zu „Hauptansicht“ und lässt sich hier weder ändern noch ausblenden.")).toBeVisible();
        for (const name of ["Symbol ändern", "Für alle ausblenden"]) expect(details().queryByRole("button", { name })).toBeNull();
        expect(screen.queryByRole("button", { name: "„Static Worksheet“ für alle ausblenden" })).toBeNull();
        // The other entries of that menu are the subgrid's own.
        expect(screen.getAllByRole("button", { name: /^„.*“ für alle ausblenden$/ }).length).toBeGreaterThan(0);
    });

    it("waits until a button that was hidden is back in the app, which alone knows how it is written", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(await others().findByRole("button", { name: /^Save & Close\s*aus$/ }));
        await user.click(details().getByRole("button", { name: "Wieder einblenden" }));
        expect(details().getByText(/^Symbol und Platz lassen sich erst ändern, wenn/)).toBeVisible();
        expect(details().queryByRole("button", { name: "Symbol ändern" })).toBeNull();
    });
});

describe("an own picture", () => {
    const file = (name: string, content: string) => new File([content], name, { type: "image/svg+xml" });
    const drawing = (color: string) => `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><path fill="${color}" /></svg>`;
    async function openUpload() {
        const window = await openPicker();
        // Microsoft's icons are open. The way to bring in a picture is there too.
        const upload = (name: string, content: string) => window.user.upload(details().getByLabelText("SVG hochladen"), file(name, content));
        return { ...window, upload };
    }

    it("goes into the solution and onto the button", async () => {
        const { user, upload, world } = await openUpload();
        expect(details().getByRole("button", { name: /^SVG hochladen/ })).toHaveTextContent("Wird sofort als Webressource in cmdkit_lab angelegt.");
        await upload("Größe ändern.svg", drawing("red"));
        expect(await details().findByRole("button", { name: "Grosse_andern" })).toHaveAttribute("aria-pressed", "true");
        expect(details().getByRole("button", { name: "Webressourcen" })).toHaveAttribute("aria-pressed", "true");
        const { webresourceid } = world.tables.webresourceset!.find(({ name }) => name === "cmdkit_/icons/Grosse_andern.svg")!;
        expect(world.tables.solutioncomponents).toContainEqual(expect.objectContaining({ objectid: webresourceid }));
        const picture = `data:image/svg+xml;base64,${btoa(drawing("red"))}`;
        await vi.waitFor(() => shownAt("Eins & <Zwei>").forEach((pictures) => expect(pictures).toContain(picture)));
        await user.click(details().getByRole("button", { name: "Fertig" }));
        expect(details().getByText("cmdkit_/icons/Grosse_andern.svg")).toBeVisible();
        await user.click(undo());
        expect(details().getByText("Save")).toBeVisible();
    });

    it("must be one the app can draw", async () => {
        const { upload, world } = await openUpload();
        const before = world.tables.webresourceset!.length;
        for (const content of ["<svg><path /></svg>", '<svg xmlns="http://www.w3.org/2000/svg"><path></svg>', "<html />", "hello", ""]) {
            await upload("a.svg", content);
            expect(await screen.findByRole("alert")).toHaveTextContent(
                "a.svg ist nicht das Symbol von „Eins & <Zwei>“ geworden.Das ist kein SVG, das die App zeichnen kann.",
            );
        }
        expect(world.tables.webresourceset).toHaveLength(before);
        await upload("a.svg", drawing("red"));
        expect(await details().findByRole("button", { name: "a" })).toBeVisible();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("never takes the place of another one", async () => {
        const { user, upload, hold } = await openUpload();
        await upload("a.svg", drawing("red"));
        await details().findByRole("button", { name: "a" });
        const uploading = hold("cmdkit_/icons/a.svg");
        await upload("a.svg", drawing("blue"));
        // The user may have moved on before the answer, and still learns which button it is about.
        await user.click(details().getByRole("button", { name: "Fertig" }));
        await user.click(within(screen.getByRole("navigation")).getByRole("button", { name: "Zwei" }));
        uploading();
        expect(await screen.findByRole("alert")).toHaveTextContent(
            /a\.svg ist nicht das Symbol von „Eins & <Zwei>“ .*Eine andere Webressource heißt schon so.*Vergeben ist:cmdkit_\/icons\/a\.svg/,
        );
        await user.click(screen.getByRole("button", { name: "Verstanden" }));
        expect(screen.queryByRole("alert")).toBeNull();
        // The keyboard goes on from the board.
        expect(document.body).not.toHaveFocus();
    });
});
