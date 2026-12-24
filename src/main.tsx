import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "./ui/theme/graphit.css";
import "./ui/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createFakeDataverseClient } from "./adapters/fake/fakeDataverseClient";
import { createPptbDataverseClient, hasPptbHost, pptbEnvironment } from "./adapters/pptb/pptbHost";
import { App } from "./ui/App";
import { localeOf } from "./ui/i18n";

/** Inside PPTB the tool works on the active connection, elsewhere (`npm run dev`) on the demo environment. */
async function start() {
    const inPptb = hasPptbHost();
    const locale = localeOf(navigator.language);
    document.documentElement.lang = locale;
    const root = document.getElementById("root");
    if (!root) throw new Error("#root is missing in index.html");
    // The shipped tool holds no demo data.
    if (!inPptb && import.meta.env.PROD) throw new Error("This tool runs inside the Power Platform ToolBox.");
    const client = inPptb || import.meta.env.PROD ? createPptbDataverseClient(window.dataverseAPI) : createFakeDataverseClient();
    const environment = inPptb ? await pptbEnvironment(window.toolboxAPI.connections) : { name: "Command Lab", stage: "Demo" };
    createRoot(root).render(
        <StrictMode>
            <App client={client} environment={environment} locale={locale} />
        </StrictMode>,
    );
}

void start();
