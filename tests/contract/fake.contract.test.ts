import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { describePublishContract } from "./publishContract";
import { describeRibbonContract } from "./ribbonContract";

describeRibbonContract("fake", createFakeDataverseClient());

const world = demoWorld();
describePublishContract("fake", createFakeDataverseClient(world), createFakeDataverseActions(world), (name) => {
    world.tables.webresourceset = world.tables.webresourceset!.filter((row) => row.name !== name);
    return Promise.resolve();
});
