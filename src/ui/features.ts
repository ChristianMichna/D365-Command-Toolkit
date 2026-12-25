/** Which of the features for experts the window shows. */
import { createContext, use } from "react";
import { isShown, type Feature, type SettingsState } from "../app/settingsStore";

export const FeaturesContext = createContext<SettingsState["features"]>([]);
export const useFeature = (feature: Feature) => isShown({ features: use(FeaturesContext) }, feature);
