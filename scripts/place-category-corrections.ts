import { centralLibraryAed } from "../src/shared/aedLocations";
import type { Place } from "../src/shared/types";

export function deduplicateAedLocations(places: Place[], labelsForCategories: (ids: string[]) => string[]): Place[] {
  const hasCanonicalAed = places.some((place) =>
    place.id === centralLibraryAed.aedId && place.subcategory === "aed" &&
    Number.isFinite(place.lat) && Number.isFinite(place.lng)
  );
  if (!hasCanonicalAed) return places;

  return places.map((place) => {
    if (place.id !== centralLibraryAed.facilityId || place.subcategory !== "public_facilities") return place;
    const categories = place.categories?.filter((id) => id !== "aed" && id !== "safety");
    if (!categories || categories.length === place.categories?.length) return place;

    const categoryLabels = labelsForCategories(categories);
    return { ...place, categories, categoryLabels, categoryLabel: categoryLabels.join("・") };
  });
}
