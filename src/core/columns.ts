/** The columns of a table a condition can ask for, by the names the users know. */
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows } from "./webApi";

export interface Column {
    /** The logical name, e.g. "statecode". */
    name: string;
    displayName: string;
    /** The values to choose from, the way a rule writes them. Null for a text. */
    values: Array<{ value: string; displayName: string }> | null;
}

interface Label {
    UserLocalizedLabel: { Label: string } | null;
}
interface Option {
    Value: number;
    Label: Label;
}
interface ColumnRow {
    LogicalName: string;
    DisplayName: Label;
    OptionSet?: { Options?: Option[]; TrueOption?: Option; FalseOption?: Option };
}

/** The app was seen to compare these the way the ribbon writes them. Dataverse answers for one type at a time. */
const TYPES = ["Picklist", "State", "Status", "Boolean", "String"];

function columnOf({ LogicalName: name, DisplayName, OptionSet: set }: ColumnRow): Column[] {
    const displayName = DisplayName.UserLocalizedLabel?.Label;
    // Nobody can put a column without a name on a form.
    if (!displayName) return [];
    const options = set?.Options ?? [set?.TrueOption, set?.FalseOption].flatMap((option) => option ?? []);
    const values = options.map(({ Value, Label }) => ({ value: String(Value), displayName: Label.UserLocalizedLabel?.Label || String(Value) }));
    return [{ name, displayName, values: set ? values : null }];
}

export async function loadColumns(client: DataverseClient, table: string): Promise<Column[]> {
    const rows = await Promise.all(
        TYPES.map((type) => {
            const set = `EntityDefinitions(LogicalName='${table}')/Attributes/Microsoft.Dynamics.CRM.${type}AttributeMetadata`;
            // Columns that belong to another one, such as the name of a lookup, have no value of their own.
            const url = collectionUrl(set, { select: ["LogicalName", "DisplayName"], filter: "AttributeOf eq null" });
            return getRows<ColumnRow>(client, type === "String" ? url : `${url}&$expand=OptionSet`);
        }),
    );
    return rows
        .flat()
        .flatMap(columnOf)
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
}
