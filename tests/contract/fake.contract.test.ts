import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { describeRibbonContract } from "./ribbonContract";

describeRibbonContract("fake", createFakeDataverseClient());
