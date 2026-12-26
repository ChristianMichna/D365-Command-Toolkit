/**
 * The texts of modern commands in every language. Dataverse keeps them apart from the rows, whose columns only have the language of the user.
 * Whoever has no text in their own language reads the one of the language the environment was made in. That is what the documentation says; the
 * environment for the tests only has one language.
 */
import { loadLanguages } from "../languages";
import type { DataverseClient, RowRequest } from "../ports";
import { atOnce, getWith } from "../webApi";
import { MODERN, TEXT_COLUMNS, type TextColumn } from "./modernParts";
import type { RibbonPart } from "./ownRibbon";
import { element } from "./ribbonEdits";

/** Dataverse answers for one text at a time, in about 0.1 s. */
const TEXTS_AT_ONCE = 9;

interface LocLabels {
    Label: { LocalizedLabels: Array<{ Label: string; LanguageCode: number }> };
}

/** What one text says, by the codes of the languages that have it. */
export async function loadTitles(client: DataverseClient, id: string, column: TextColumn): Promise<Map<string, string>> {
    const row = encodeURIComponent(JSON.stringify({ "@odata.id": `appactions(${id})` }));
    const url = `RetrieveLocLabels(EntityMoniker=@e,AttributeName=@a,IncludeUnpublished=@u)?@e=${row}&@a='${column}'&@u=true`;
    const { Label } = await getWith<LocLabels>(client, url, "Label");
    return new Map(Label.LocalizedLabels.map((each) => [String(each.LanguageCode), each.Label]));
}

/** Languages it does not name keep their text. */
export const titlesRequest = (id: string, column: TextColumn, titles: Array<[language: string, text: string]>): RowRequest => ({
    method: "POST",
    url: "SetLocLabels",
    body: {
        EntityMoniker: { "@odata.type": "Microsoft.Dynamics.CRM.appaction", appactionid: id },
        AttributeName: column,
        Labels: titles.map(([language, text]) => ({ Label: text, LanguageCode: Number(language) })),
    },
});

type Texts = Record<TextColumn, string | null> & { appactionid: string; uniquename: string };

/** Puts the texts that differ between the languages into labels, the way a ribbon has them. A text that is the same for everybody stays. */
export async function withLabels<Row extends Texts>(client: DataverseClient, rows: Row[]): Promise<{ rows: Row[]; labels: RibbonPart[] }> {
    const languages = rows.length ? await loadLanguages(client) : [];
    const [base = ""] = languages;
    if (languages.length < 2) return { rows, labels: [] };
    const columns = Object.entries(TEXT_COLUMNS);
    const texts = rows.flatMap((row) => columns.flatMap(([attribute, column]) => (row[column] ? [{ row, attribute, column, text: row[column] }] : [])));
    const read = await atOnce(TEXTS_AT_ONCE, texts, async ({ text, ...each }) => {
        const titles = await loadTitles(client, each.row.appactionid, each.column);
        return { ...each, titles: languages.map((language) => ({ description: titles.get(language) || titles.get(base) || text, languagecode: language })) };
    });

    const labels = new Map<string, RibbonPart>();
    const pointers = new Map<Row, Partial<Texts>>();
    for (const { row, attribute, column, titles } of read) {
        if (titles.every(({ description }) => description === titles[0]?.description)) {
            pointers.set(row, { ...pointers.get(row), [column]: titles[0]?.description });
            continue;
        }
        // A tooltip that says the same as the label shares its text, as it does in a ribbon.
        const key = JSON.stringify([row.uniquename, titles]);
        const id = labels.get(key)?.id ?? `${row.uniquename}.${attribute}`;
        const inside = element(
            "Titles",
            {},
            titles.map((title) => element("Title", title)),
        );
        labels.set(key, { id, xml: element("LocLabel", { Id: id, [MODERN]: "true" }, [inside]) });
        pointers.set(row, { ...pointers.get(row), [column]: `$LocLabels:${id}` });
    }
    return { rows: rows.map((row) => ({ ...row, ...pointers.get(row) })), labels: [...labels.values()] };
}
