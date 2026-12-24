/**
 * What every DataverseClient must answer, whether it is the in-memory fake or a live environment. The same suite runs
 * against both, so the fake cannot drift from Dataverse. It reads the lab table `cmdkit_lab`: three published buttons
 * R1 to R3 on the form and a hidden "Save & Close".
 */
import { beforeAll, describe, expect, it } from "vitest";
import { loadAppBar, type BarControl } from "../../src/core/ribbon/appBar";
import { loadOwnRibbon, loadRibbonStamp } from "../../src/core/ribbon/ownRibbon";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { loadSolutions, loadTables, type Table } from "../../src/core/solutions";
import type { DataverseClient } from "../../src/core/ports";

const allControls = (controls: BarControl[]): BarControl[] => controls.flatMap((control) => [control, ...allControls(control.children)]);

export function describeRibbonContract(name: string, client: DataverseClient): void {
    describe(`Ribbon contract: ${name}`, () => {
        let lab: Table;

        beforeAll(async () => {
            const solution = (await loadSolutions(client)).find((s) => s.name === "cmdkit_lab");
            const tables = await loadTables(client, solution!.id);
            expect(tables).toEqual([{ name: "cmdkit_lab", displayName: "Command Lab" }]);
            lab = tables[0]!;
        });

        it("returns the table's own buttons with label, command and place", async () => {
            const own = await loadOwnRibbon(client, lab.name);
            expect(ownButtons(own)).toEqual(
                [
                    ["R1", "Eins & <Zwei>", 50],
                    ["R2", "Zwei", 60],
                    ["R3", "Drei", 70],
                ].map(([key, label, sequence]) => ({
                    id: `cmdkit.lab.${String(key)}.Button`,
                    label,
                    command: `cmdkit.lab.${String(key)}.Command`,
                    location: "form",
                    sequence,
                })),
            );
        });

        it("returns every part of the ribbon, also the ones that are no button", async () => {
            const { parts } = await loadOwnRibbon(client, lab.name);
            const ids = parts.map((part) => `${part.xml.name} ${part.id}`).sort();
            const each = (kind: string, suffix: string) => ["R1", "R2", "R3"].map((key) => `${kind} cmdkit.lab.${key}.${suffix}`);
            expect(ids).toEqual([
                ...each("CommandDefinition", "Command"),
                ...each("CustomAction", "CustomAction"),
                "DisplayRule cmdkit.lab.NurAdmin",
                ...each("EnableRule", "Enable"),
                "HideCustomAction cmdkit.lab.HideFlow",
                ...each("LocLabel", "Label"),
            ]);
        });

        it("returns an empty ribbon for a table nobody customized", async () => {
            expect((await loadOwnRibbon(client, "account")).parts).toEqual([]);
        });

        it("keeps the stamp of a table as long as nobody publishes", async () => {
            expect(await loadRibbonStamp(client, lab.name)).toBe(await loadRibbonStamp(client, lab.name));
            expect(await loadRibbonStamp(client, lab.name)).not.toBe(await loadRibbonStamp(client, "account"));
        });

        it("returns the form's bar in the order of the app, with own and standard buttons and without the hidden one", async () => {
            const bar = await loadAppBar(client, lab, "form");
            const save = bar.groups[0]!;
            const labels = save.controls.map((control) => control.label);
            expect(save.label).toBe("Save");
            expect(labels.slice(0, 2)).toEqual(["Save", "Mark Complete"]);
            expect(labels.filter((label) => ["Eins & <Zwei>", "Zwei", "Drei", "Delete"].includes(label))).toEqual(["Eins & <Zwei>", "Zwei", "Delete", "Drei"]);
            expect(labels).not.toContain("Save & Close");
        });

        it.each(["form", "view", "subgrid"] as const)("returns a %s bar whose texts are all readable", async (location) => {
            const bar = await loadAppBar(client, lab, location);
            const controls = allControls(bar.groups.flatMap((group) => group.controls));
            expect(controls.length).toBeGreaterThan(5);
            expect(controls.filter((control) => /\$|\{0\}/.test(control.label))).toEqual([]);
            expect(controls.filter((control) => control.id.includes("|"))).toEqual([]);
        });

        it("returns the menu of a flyout with its entries", async () => {
            const bar = await loadAppBar(client, lab, "form");
            const process = bar.groups.flatMap((group) => group.controls).find((control) => control.label === "Process");
            expect(process?.children.map((child) => child.label)).toContain("Switch Process");
        });
    });
}
