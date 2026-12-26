import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./ui/theme/graphit.css";
import "./ui/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { demoWorld } from "./adapters/fake/fakeDataverseClient";
import { createFakeHost } from "./adapters/fake/fakeHost";
import { createFakeLocalStore } from "./adapters/fake/fakeLocalStore";
import {
    createPptbDataverseActions,
    createPptbDataverseClient,
    createPptbLocalStore,
    createPptbOpenPage,
    createPptbSaveFile,
    hasPptbHost,
    pptbEnvironment,
} from "./adapters/pptb/pptbHost";
import { App, type WindowHost } from "./ui/App";
import { localeOf } from "./ui/i18n";

const inPptb = hasPptbHost();
const locale = localeOf(navigator.language);
document.documentElement.lang = locale;

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

const createPptbHost = (): WindowHost => ({
    client: createPptbDataverseClient(window.dataverseAPI),
    actions: createPptbDataverseActions(window.dataverseAPI, async () => (await pptbEnvironment(window.toolboxAPI.connections))?.url),
    localStore: createPptbLocalStore(window.toolboxAPI.settings),
    saveFile: createPptbSaveFile(window.toolboxAPI.fileSystem),
    openPage: createPptbOpenPage(window.toolboxAPI.utils),
    loadEnvironment: () => pptbEnvironment(window.toolboxAPI.connections),
});

if (import.meta.env.PROD && !inPptb) {
    root.textContent = "D365 Command Toolkit runs inside the Power Platform ToolBox.";
} else {
    // Outside PPTB (`npm run dev`) the window works on the demo environment. The build holds no demo data. A draft is still there after a reload.
    const host = inPptb || import.meta.env.PROD ? createPptbHost() : createFakeHost(demoWorld(), createFakeLocalStore(sessionStorage));
    createRoot(root).render(
        <StrictMode>
            <App host={host} locale={locale} />
        </StrictMode>,
    );
}
