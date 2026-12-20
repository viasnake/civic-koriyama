import { expect, test } from "@playwright/test";
import { deduplicateAedLocations } from "../../scripts/place-category-corrections";
import { centralLibraryAed } from "../../src/shared/aedLocations";
import { placesToFeatureCollection } from "../../src/shared/normalize";
import type { Place } from "../../src/shared/types";

const { aedId, facilityId } = centralLibraryAed;
const historicalSource = "https://www.city.koriyama.lg.jp/uploaded/attachment/1727.csv";
const aed: Place = {
  id: aedId, name: "Central Library", category: "safety", subcategory: "aed",
  categoryLabel: "AED", categories: ["aed", "safety"], lat: 37.39374074, lng: 140.3742133,
  phone: "024-123-4567", sourceUrl: historicalSource
};
const facility: Place = {
  id: facilityId, name: "Central Library", category: "facility", subcategory: "public_facilities",
  categoryLabel: "AED・Wi-Fi・Facility", categories: ["public_facilities", "facility", "aed", "safety", "public_wifi"],
  lat: 37.393852, lng: 140.374352
};
const hall: Place = {
  ...facility, id: "place_public_facilities_c54cfe93c2", name: "Audiovisual Hall",
  categories: ["public_facilities", "facility"], categoryLabel: "Facility", lat: 37.393812, lng: 140.374311
};
const corrected = (places: Place[]) => deduplicateAedLocations(places, (categories) =>
  [...(categories.includes("public_wifi") ? ["Wi-Fi"] : []), "Facility"]
);

test("AED correction preserves other locations and requires a mappable canonical AED", () => {
  for (const input of [[facility, aed, hall], [aed, hall, facility]]) {
    const result = corrected(input);
    expect(result.map(({ id, lat, lng }) => ({ id, lat, lng })))
      .toEqual(input.map(({ id, lat, lng }) => ({ id, lat, lng })));
    expect(result.filter((place) => place.categories?.includes("aed"))).toEqual([aed]);
    expect(result.find(({ id }) => id === facility.id)).toEqual({
      ...facility, categories: ["public_facilities", "facility", "public_wifi"],
      categoryLabel: "Wi-Fi・Facility", categoryLabels: ["Wi-Fi", "Facility"]
    });
    expect(result.find(({ id }) => id === hall.id)).toBe(hall);
    expect(placesToFeatureCollection(result).features.filter(({ properties }) => properties.categories?.includes("aed"))
      .map(({ id }) => id)).toEqual([aedId]);
  }
  const missingCoordinates = { ...aed, lat: undefined };
  expect(corrected([facility, missingCoordinates])).toEqual([facility, missingCoordinates]);
  expect(corrected([facility])).toEqual([facility]);
});

test("legacy library AED link selects the AED without changing ordinary facility links", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const places = corrected([facility, aed, hall]);
  const generated_at = "2026-12-20T00:00:00Z";
  await page.route("**/generated/places.json", (route) => route.fulfill({ json: { generated_at, places, count: places.length } }));
  await page.route("**/generated/places.geojson", (route) => route.fulfill({ json: placesToFeatureCollection(places) }));
  const items = places.map(({ id, name, category, categories, categoryLabel }) =>
    ({ id, type: "place", name, category, categories, categoryLabel, keywords: name })
  );
  await page.route("**/generated/search-index.json", (route) => route.fulfill({ json: { generated_at, items } }));
  await page.route("https://*.tile.openstreetmap.org/**", (route) => route.abort());

  const detail = page.locator(".map-detail-popover");
  const chosen = (id: string) => page.locator(`[data-place-id="${id}"][aria-pressed="true"]`);
  const guide = detail.getByRole("link", { name: /郡山市のAEDマップ案内/ });
  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`/map?category=aed&selected=${facilityId}&view=map`);
    await expect(detail.locator(".card-kicker")).toHaveText("AED");
    await expect(chosen(aedId)).toHaveCount(1);
    await expect(page.locator("[data-place-id]")).toHaveCount(1);
    await expect(detail.getByRole("link", { name: /Google Maps/ })).toHaveAttribute("href", /37\.39374074/);
    await expect(detail.getByRole("link", { name: "024-123-4567" })).toHaveAttribute("href", "tel:024-123-4567");
    await expect(guide).toHaveAttribute("href", "https://www.city.koriyama.lg.jp/soshiki/70/7153.html");
    await expect(guide).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".map-pin.is-selected")).toHaveCount(1);
    await expect(detail.locator("h2")).not.toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
    expect(new URL(page.url()).searchParams.get("selected")).toBe(facilityId);

    await detail.getByRole("button", { name: "閉じる" }).click();
    await expect(detail).toHaveCount(0);
    await expect(page.locator(".map-canvas")).toBeFocused();
  }

  await page.goto(`/map?category=aed&selected=${aedId}&view=map`);
  await expect(chosen(aedId)).toHaveCount(1);

  for (const category of ["category=public_wifi&", ""]) {
    await page.goto(`/map?${category}selected=${facilityId}&view=map`);
    await expect(detail.locator(".card-kicker")).toContainText("Wi-Fi");
    await expect(chosen(facilityId)).toHaveCount(1);
    await expect(guide).toHaveCount(0);
    await expect(detail.getByRole("link", { name: /Google Maps/ })).toHaveAttribute("href", /37\.393852/);
  }

  await page.goto(`/map?category=aed&selected=${facilityId}&view=map&q=Central`);
  await expect(chosen(aedId)).toHaveCount(1);
  await expect(page.locator("[data-place-id]")).toHaveCount(1);

  await page.goto(`/map?category=aed&selected=${facilityId}&view=map&q=no-match`);
  await expect(page.locator("[data-place-id]")).toHaveCount(0);
  await expect(detail.getByRole("heading", { name: "Central Library" })).toHaveCount(0);

  for (const place of [aed, facility, hall]) {
    await page.goto(`/place/${place.id}`);
    await expect(page.getByRole("heading", { name: place.name, level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /Google Maps/ })).toHaveAttribute("href", new RegExp(String(place.lat).replace(".", "\\.")));
  }

  const otherSources = places.map((place) => place.id === aedId ? { ...place, sourceUrl: "https://example.test/current.csv" } : place);
  await page.route("**/generated/places.json", (route) => route.fulfill({ json: { generated_at, places: otherSources, count: otherSources.length } }));
  await page.goto(`/map?category=aed&selected=${aedId}&view=map`);
  await expect(chosen(aedId)).toHaveCount(1);
  await expect(guide).toHaveCount(0);
});

test("only the unavailable historical AED source is non-clickable and has separate official guidance", async ({ page }) => {
  const otherSource = "https://example.test/public-data.csv";
  const sameSourceOtherDataset = { ...facility, id: "other-dataset", sourceUrl: historicalSource };
  const otherAed = { ...aed, id: "other-aed", sourceUrl: otherSource };
  const places = [
    { ...aed, sourceUrl: historicalSource },
    { ...facility, sourceUrl: otherSource },
    sameSourceOtherDataset,
    otherAed
  ];
  await page.route("**/generated/places.json", (route) =>
    route.fulfill({ json: { generated_at: "2026-12-20T00:00:00Z", places, count: places.length } })
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const meta = page.locator(".place-detail-meta");
  const guide = meta.getByRole("link", { name: /郡山市のAEDマップ案内/ });
  await page.goto(`/place/${aed.id}`);
  await expect(meta.locator("div").filter({ has: page.getByText("出典", { exact: true }) }).locator("dd"))
    .toHaveText("郡山市の旧AEDデータ（閲覧不可）");
  await expect(meta.locator(`a[href="${historicalSource}"]`)).toHaveCount(0);
  await expect(meta.locator("div").filter({ has: page.getByText("関連情報", { exact: true }) }).locator("a"))
    .toHaveAttribute("href", "https://www.city.koriyama.lg.jp/soshiki/70/7153.html");

  for (const place of [places[1], sameSourceOtherDataset, otherAed]) {
    await page.goto(`/place/${place.id}`);
    await expect(meta.getByRole("link", { name: /郡山市オープンデータ/ })).toHaveAttribute("href", place.sourceUrl);
    await expect(guide).toHaveCount(0);
  }
});
