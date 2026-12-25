/** Which of the features for experts the window shows. */
import { createContext, use } from "react";
import { isShown, type Feature, type SettingsState } from "../app/settingsStore";

type Features = Pick<SettingsState, "features" | "toggle">;
export const FeaturesContext = createContext<Features>({ features: [], toggle: () => {} });
export const useFeature = (feature: Feature) => isShown(use(FeaturesContext), feature);
/** For a button that is only there while the feature is off. */
export const useSwitchOn = () => use(FeaturesContext).toggle;
