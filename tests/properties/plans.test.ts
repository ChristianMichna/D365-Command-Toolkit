/** Whatever an AI plans: either it learns what is wrong, or the ribbon is one the tool would publish. */
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import type { PlanReport } from "../../src/core/agent/checkPlan";
import { connect, disconnect, read, resultOf, store } from "../support/agent";
import { menu, mixedMenu } from "../support/drafts";

const TARGET = { solution: "cmdkit_lab", table: "cmdkit_lab" };
const oneOf = <T>(...values: T[]) => fc.constantFrom(...values);
const button = oneOf(
    "a",
    "b",
    "cmdkit.lab.R1.Button",
    "cmdkit.lab.R3.Button",
    "own.M.Menu",
    "own.M.A",
    "Mscrm.Form.cmdkit_lab.Save",
    "Mscrm.Form.cmdkit_lab.SaveAndClose",
    "Mscrm.HomepageGrid.cmdkit_lab.MBPF.ConvertTo",
);
const place = fc.oneof(
    button.map((before) => ({ before })),
    button.map((after) => ({ after })),
    button.map((into) => ({ into })),
);
const word = oneOf("Eins", "a & <b>", "$x", "");
const single = fc.oneof(
    fc.record({ kind: fc.constant("formState"), state: oneOf("Create", "Disabled"), inverted: fc.boolean() }),
    fc.record({ kind: fc.constant("selection"), minimum: oneOf(0, 1), maximum: oneOf(null, 1, 5) }),
    fc.record({
        kind: fc.constant("value"),
        column: oneOf("statecode", "cmdkit_name"),
        value: oneOf("1", ""),
        orUnknown: fc.boolean(),
        inverted: fc.boolean(),
    }),
    fc.record({ kind: fc.constant("privilege"), privilege: oneOf("Read", "Assign") }),
);
const demand = fc.oneof(single, fc.record({ kind: fc.constant("anyOf"), of: fc.array(single, { minLength: 2, maxLength: 3 }) }));
const named = oneOf({ type: "enable", id: "cmdkit.lab.R3.Enable" }, { type: "display", id: "cmdkit.lab.NurAdmin" });
const action = oneOf({ kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" }, { kind: "url", address: "/main.aspx?a=1&b=2" });
const change = fc.oneof(
    fc.record({ do: fc.constant("addButton"), name: oneOf("a", "b"), label: word, menu: fc.boolean(), place: fc.option(place) }),
    fc.record({ do: fc.constant("moveButton"), button, place }),
    fc.record({ do: fc.constant("deleteButton"), button }),
    fc.record({ do: fc.constant("setText"), button, text: oneOf("label", "tooltipTitle", "tooltip"), value: word, language: oneOf(null, "1033", "1031") }),
    fc.record({ do: fc.constant("setIcon"), button, icon: oneOf(null, "Edit", "$webresource:cmdkit_/star.svg") }),
    fc.record({ do: oneOf("hide", "showAgain"), button }),
    fc.record({ do: fc.constant("setAction"), button, at: oneOf(null, 0), action }),
    fc.record({ do: fc.constant("removeAction"), button, at: fc.constant(0) }),
    fc.record({ do: fc.constant("addCondition"), button, condition: fc.oneof(demand, named) }),
    fc.record({ do: fc.constant("changeCondition"), button, condition: named, to: demand, forAll: fc.boolean() }),
    fc.record({ do: fc.constant("removeCondition"), button, condition: named }),
);

afterEach(disconnect);

describe("any plan of an AI", () => {
    it("is explained, or leads to a ribbon without a problem", async () => {
        connect((world) => store(world, menu("own.M", "A", "B"), ...mixedMenu("own.X")));
        const { version } = await read({ table: "cmdkit_lab" });
        const check = async (changes: unknown[]) => (await resultOf({ action: "check", ...TARGET, version, changes })) as PlanReport;
        await fc.assert(
            fc.asyncProperty(fc.array(change, { minLength: 1, maxLength: 6 }), async (changes) => {
                const report = await check(changes);
                if (report.valid) {
                    expect(report.after.problems).toEqual([]);
                    return;
                }
                expect(report.problems.map(({ problem }) => problem).filter((problem) => problem.startsWith("This would break"))).toEqual([]);
                // The changes without a problem are a plan of their own.
                const wrong = new Set(report.problems.map((each) => each.change));
                const others = changes.filter((_, index) => !wrong.has(index));
                if (others.length) expect(await check(others)).toMatchObject({ valid: true });
            }),
            { numRuns: 100 },
        );
    }, 30_000);
});
