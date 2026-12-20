import type { FeatureCollection, Place, PointFeature } from "./types";

export function placeIdFromFeature(feature: PointFeature): string | undefined {
  return feature.id === undefined ? undefined : String(feature.id);
}

export function mapEligiblePlaceIds(places: Place[], collection: FeatureCollection): Set<string> {
  const placeIds = new Set(
    places
      .filter((place) => place.lat !== undefined && place.lng !== undefined)
      .map((place) => place.id)
  );
  const featureIds = new Set(
    collection.features.map(placeIdFromFeature).filter((id): id is string => Boolean(id))
  );

  return new Set(Array.from(placeIds).filter((id) => featureIds.has(id)));
}
