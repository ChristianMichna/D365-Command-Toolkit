/** Puts what a script has sent into words. */
import type { Sent } from "./guard";
import type { Kind } from "./texts";

export const pathOf = (url: string) => url.replace(/\?.*/s, "");
/** Dataverse writes the names of its tables in small letters, a script sends a new record to one of them. */
const isPlainPost = ({ method, url }: Sent) => method === "POST" && /\/api\/data\/v[\d.]+\/[a-z\d_]+$/.test(pathOf(url));
/** A new record that belongs to another one, such as `accounts(1)/Account_Tasks`. The name of an action has a dot at this place. */
const isRelatedPost = ({ method, url }: Sent) => method === "POST" && /\/api\/data\/v[\d.]+\/.+\)\/\w+$/.test(pathOf(url));
/** The names of tables are plurals here. One that is none may just as well belong to an action. */
export const createsRecord = (request: Sent) => (isPlainPost(request) && /(s|set)$/.test(pathOf(request.url))) || isRelatedPost(request);

export function kindOf(request: Sent): Kind {
    const { method, url } = request;
    const path = pathOf(url);
    if (/^https?:/.test(url) && !url.startsWith(location.origin)) return "foreign";
    if (path.includes("/XRMServices/")) return "soap";
    if (path.endsWith("/$batch")) return "batch";
    if (!/\/api\/data\//.test(path) || path.endsWith("/$ref")) return "other";
    if (method === "PATCH") return "update";
    // Without a key at the end it empties one column.
    if (method === "DELETE") return path.endsWith(")") ? "remove" : "update";
    if (createsRecord(request)) return "create";
    if (isPlainPost(request)) return "createOrAction";
    return method === "POST" ? "action" : "other";
}

const shortened = (text: string) => text.replace(location.origin, "").replace(/\/api\/data\/v[\d.]+\//, "");
const onOneLine = (text: string) => text.replace(/\s+/g, " ").slice(0, 300);

/** The address without what is the same for all, and the content on one line. */
export function textOf(request: Sent): string {
    const { method, url, body } = request;
    const kind = kindOf(request);
    if (kind === "batch") {
        const requests = [...body.matchAll(/^[ \t]*([a-z]+[ \t]+\S+)[ \t]+HTTP\/\d/gim)].map(([, each = ""]) => shortened(each));
        return requests.length ? requests.join(", ") : onOneLine(body);
    }
    return `${kind === "other" ? `${method} ` : ""}${shortened(url)}${body ? `: ${onOneLine(body)}` : ""}`;
}
