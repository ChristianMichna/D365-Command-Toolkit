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

const inPptb = hasPptbHost();
const locale = localeOf(navigator.language);
document.documentElement.lang = locale;

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

if (import.meta.env.PROD && !inPptb) {
    root.textContent = "D365 Command Toolkit runs inside the Power Platform ToolBox.";
} else {
    // Outside PPTB (`npm run dev`) the window works on the demo environment. The build holds no demo data.
    const client = inPptb || import.meta.env.PROD ? createPptbDataverseClient(window.dataverseAPI) : createFakeDataverseClient();
    const loadEnvironment = () => (inPptb ? pptbEnvironment(window.toolboxAPI.connections) : Promise.resolve({ name: "Command Lab", url: ".", stage: "Demo" }));
    createRoot(root).render(
        <StrictMode>
            <App client={client} loadEnvironment={loadEnvironment} locale={locale} />
        </StrictMode>,
    );
}
