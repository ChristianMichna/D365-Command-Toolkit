import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { describePublishContract } from "./publishContract";
import { describeRibbonContract } from "./ribbonContract";

describeRibbonContract("fake", createFakeDataverseClient());

const world = demoWorld();
describePublishContract("fake", createFakeDataverseClient(world), createFakeDataverseActions(world), {
    deletePicture(name) {
        world.tables.webresourceset = world.tables.webresourceset!.filter((row) => row.name !== name);
        return Promise.resolve();
    },
    async withEmptySolution(work) {
        const solution = { id: crypto.randomUUID(), name: `cmdkit_empty${world.tables.solutions!.length}`, displayName: "Empty", prefix: "cmdkit" };
        world.tables.solutions!.push({ solutionid: solution.id, uniquename: solution.name, friendlyname: "Empty", isvisible: true, ismanaged: false });
        await work(solution);
    },
});
