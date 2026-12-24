/**
 * A command bar as the app draws it. The tool reads it from the same place as the app: `GetClientMetadata`, a function
 * Microsoft does not document. It answers in about a second, while the documented RetrieveEntityRibbon took up to 53
 * seconds, and it alone shows whether a published change has reached the app. Nothing else may depend on it, so the
 * tool keeps working with the own ribbon when Microsoft changes it.
 *
 * Not included yet: modern commands, which the app only gets for a named app.
 */
import type { DataverseClient } from "../ports";
import type { Table } from "../solutions";
import { APP_CONTEXT, type BarLocation } from "./location";

export interface AppBar {
    table: string;
    location: BarLocation;
    groups: BarGroup[];
}

interface BarGroup {
    id: string;
    label: string;
    controls: BarControl[];
}

export interface BarControl {
    id: string;
    label: string;
    /** Null for a control that runs nothing itself. */
    command: string | null;
    /** The entries of a menu; empty for a plain button. */
    children: BarControl[];
}

/** The part of the answer the tool reads. */
interface RawControl {
    Id: string;
    Command?: string;
    LabelText?: string;
    Menu?: { MenuSection?: Array<{ Item?: { Items?: RawControl[] } }> };
}
interface RawTabs {
    Tab?: Array<{ Groups?: { Group?: Array<{ Id: string; Title?: string; Controls?: { Items?: RawControl[] } }> } }>;
}
interface AppMetadata {
    Ribbons?: Array<{ EntityLogicalName: string; Context: string; Layout?: { Tabs?: RawTabs; ContextualTabs?: RawTabs } }>;
    Labels?: Array<{ LabelColumnName: string; Value: string }>;
    ResourceStrings?: Array<Array<{ Key: string; Value: string }>>;
}

/** Ids come as "contact|NoRelationship|Form|Mscrm.SavePrimary"; only the last piece is the ribbon id. */
const ribbonId = (id: string) => id.slice(id.lastIndexOf("|") + 1);

/** Texts are plain, or point to a label of a solution or to a text of the app, which may have a gap for the table's name. */
function textReader(metadata: AppMetadata, table: Table): (text: string) => string {
    const labels = new Map(metadata.Labels?.map((label) => [label.LabelColumnName, label.Value]));
    const resources = new Map(metadata.ResourceStrings?.flat().map((resource) => [resource.Key, resource.Value]));
    return (text) => {
        const [, source, key = ""] = /^\$(LocLabels|Resources)(?:\([^)]*\))?:(.*)$/.exec(text) ?? [];
        const found = source === "LocLabels" ? labels.get(key) : resources.get(key);
        return (found ?? text).replaceAll("{0}", () => table.displayName);
    };
}

export async function loadAppBar(client: DataverseClient, table: Table, location: BarLocation): Promise<AppBar> {
    const context = APP_CONTEXT[location];
    const query = JSON.stringify({ MetadataType: "ribbon", EntityLogicalName: table.name, MetadataNames: [context], GetDefault: false });
    const answer = (await client.getJson(`GetClientMetadata(ClientMetadataQuery=@q)?@q=${encodeURIComponent(query)}`)) as { Metadata: string };
    const metadata = JSON.parse(answer.Metadata) as AppMetadata;
    const layout = metadata.Ribbons?.[0]?.Layout;
    // The app fills a subgrid from the contextual tabs. A view has some too, but those belong to its chart area.
    const tabs = location === "subgrid" ? layout?.ContextualTabs : layout?.Tabs;
    if (!tabs?.Tab) throw new Error(`The app data holds no ${location} command bar for ${table.name}.`);

    const readable = textReader(metadata, table);
    const control = (raw: RawControl): BarControl => ({
        id: ribbonId(raw.Id),
        label: readable(raw.LabelText ?? ribbonId(raw.Id)),
        command: raw.Command === undefined ? null : ribbonId(raw.Command),
        children: (raw.Menu?.MenuSection ?? []).flatMap((section) => section.Item?.Items ?? []).map(control),
    });
    const groups = tabs.Tab.flatMap((tab) => tab.Groups?.Group ?? []).map((group) => ({
        id: ribbonId(group.Id),
        label: readable(group.Title ?? ""),
        controls: (group.Controls?.Items ?? []).map(control),
    }));
    return { table: table.name, location, groups };
}
