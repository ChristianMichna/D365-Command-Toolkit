/**
 * The entry for AI agents (agents.headlessEntry in pptb.config.json, built to dist/headless.cjs). PPTB calls `invokeHeadless` without a
 * window, with the objects of the host on globalThis for the connection the agent has chosen.
 */
import { createPptbDataverseClient } from "./adapters/pptb/pptbHost";
import { TIME_LIMIT_MS, within } from "./app/within";
import { actionIn, runAgentTool, type AgentAnswer } from "./core/agent/agentTool";
import type { DataverseClient } from "./core/ports";

/** What PPTB hands over besides the input. The token of the caller is deliberately not used. */
interface HeadlessContext {
    updateProgress: (percent: number, message: string) => void;
    logger: { info: (message: string) => void };
}

function connect(): DataverseClient {
    const { dataverseAPI } = globalThis as { dataverseAPI?: DataverseAPI.API };
    if (!dataverseAPI) throw new Error("There is no connection. Choose one in Power Platform ToolBox first.");
    const client = createPptbDataverseClient(dataverseAPI);
    return { getJson: (url) => within(TIME_LIMIT_MS, client.getJson(url)) };
}

export async function invokeHeadless(input: unknown, { updateProgress, logger }: HeadlessContext): Promise<AgentAnswer> {
    // Only a known name goes into the log, nothing else the caller has written.
    const action = actionIn(input) ?? "(unknown)";
    logger.info(`Command Toolkit: ${action}`);
    updateProgress(10, "Reading from Dataverse");
    const answer = await runAgentTool(input, connect);
    logger.info(`Command Toolkit: ${action} ended with ${answer.status}`);
    updateProgress(100, answer.status);
    return answer;
}
