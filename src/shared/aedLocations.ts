import type { Place } from "./types";

// Koriyama's AED dataset and the facilities dataset describe the same AED.
export const centralLibraryAed = {
  facilityId: "place_public_facilities_6b5866ab5a",
  aedId: "place_aed_16c5f885f9"
} as const;

const historicalAedSource = "https://www.city.koriyama.lg.jp/uploaded/attachment/1727.csv";
export const officialAedGuideUrl = "https://www.city.koriyama.lg.jp/soshiki/70/7153.html";

export function hasUnavailableAedSource(place: Pick<Place, "subcategory" | "sourceUrl">): boolean {
  return place.subcategory === "aed" && place.sourceUrl === historicalAedSource;
}
