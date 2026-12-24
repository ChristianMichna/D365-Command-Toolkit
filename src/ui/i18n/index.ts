/** The languages of the tool. A new one is a file like `de.ts` and a line here; the compiler lists what is missing. */
import { createContext, use } from "react";
import { de } from "./de";
import { en, type Messages } from "./en";

export type { Messages } from "./en";

const CATALOGS = { en, de } satisfies Record<string, Messages>;
export type Locale = keyof typeof CATALOGS;

export const MessagesContext = createContext<Messages>(en);
export const useMessages = () => use(MessagesContext);
export const messagesFor = (locale: Locale): Messages => CATALOGS[locale];

/** German for a German system, English for everyone else, until the tool has settings. */
export const localeOf = (language: string): Locale => (language.toLowerCase().startsWith("de") ? "de" : "en");
