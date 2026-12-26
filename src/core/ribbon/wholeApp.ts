/**
 * The ribbon of no table. It holds the own buttons of the bar at the very top of every app, and those somebody has given to all tables. Dataverse
 * keeps it like the one of a table, only without the name of one. So the tool treats it as the ribbon of a table with a name that stands for that.
 */
import type { Table } from "../solutions";
import { textLiteral } from "../webApi";
import { BAR_LOCATIONS, type BarLocation } from "./location";
import { TABLE_NAME } from "./references";

/** The app calls it "null" too when it asks for its data. No table can have this name, because the ones of customers begin with a prefix. */
const NAME = "null";
/** The window says it in the language of the user. */
export const WHOLE_APP: Table = { name: NAME, displayName: "Whole app", traits: [] };
export const isWholeApp = (table: string): boolean => table === NAME;

/** What new ids say about where they belong. */
export const nameInIds = (table: string): string => (isWholeApp(table) ? "TopBar" : table);

export const barsOf = (table: string): readonly BarLocation[] => (isWholeApp(table) ? ["top"] : BAR_LOCATIONS);

/** The way a query names the owner of a part of a ribbon. */
export const entityLiteral = (table: string): string => (isWholeApp(table) ? "null" : textLiteral(table));

/** An id or a place of a part for all tables, as this table has it. In their own ribbon such parts keep the placeholder. */
export const idIn = (table: string, id: string): string => (isWholeApp(table) ? id : id.replaceAll(TABLE_NAME, table));
