import { expect, test, type Page } from "@playwright/test";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { placesToFeatureCollection } from "../../src/shared/normalize";
import type { Place, SearchIndexData } from "../../src/shared/types";

test("search uses the generated map count and defers geometry until opening the map", async ({ page }, testInfo) => {
  const mapped: Place = {
    id: "mapped", name: "Marker", category: "aed", categoryLabel: "AED", lat: 37.39, lng: 140.37
  };
  const noFeature = { ...mapped, id: "no-feature", name: "Marker Annex" };
  const noCoordinates = { ...mapped, id: "no-coordinates", name: "Marker Office", lng: undefined };
  const places = [noFeature, noCoordinates, mapped];
  const geojson = placesToFeatureCollection([mapped, { ...noCoordinates, lng: 140.37 }]);
  const generated_at = "2026-12-20T00:00:00Z";
  const cwd = testInfo.outputPath("snapshot");
  const directory = join(cwd, "public", "generated");
  await mkdir(directory, { recursive: true });
  const data: Record<string, object> = {
    "places.json": { generated_at, places, count: places.length },
    "places.geojson": { generated_at, ...geojson },
    "news.json": {
      generated_at,
      entries: [{
        id: "news", title: "Marker Notice", category: "life", categoryLabel: "Life",
        link: "https://example.test/notice", tags: []
      }]
    }
  };
  await Promise.all(Object.entries(data).map(([name, contents]) =>
    writeFile(join(directory, name), JSON.stringify(contents))
  ));
  const buildIndex = () => promisify(execFile)(process.execPath, [
    resolve("node_modules/tsx/dist/cli.mjs"), resolve("scripts/build-search-index.ts")
  ], { cwd });
  await buildIndex();
  const index: SearchIndexData = JSON.parse(await readFile(join(directory, "search-index.json"), "utf8"));
  expect(index.mapEligibilityIndexed).toBe(true);
  expect(index.items.map(({ id, mapEligible }) => [id, mapEligible])).toEqual([
    ["no-feature", undefined], ["no-coordinates", undefined], ["mapped", true], ["news", undefined]
  ]);
  data["search-index.json"] = index;
  await writeFile(join(directory, "places.geojson"), JSON.stringify({ ...geojson, generated_at: "2026-12-19T00:00:00Z" }));
  await expect(buildIndex()).rejects.toThrow("places.json and places.geojson must come from the same generation");

  const generatedRequests: string[] = [];
  await page.route("**/generated/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    generatedRequests.push(name);
    return data[name] ? route.fulfill({ json: data[name] }) : route.abort();
  });
  await page.goto("/search?type=place&q=Marker");
  await expect(page.locator(".place-card h3 a")).toHaveText(["Marker", "Marker Annex", "Marker Office"]);
  await expect(page.locator(".place-card h3 a").first()).toHaveAttribute("href", "/place/mapped");
  const mapLink = page.getByRole("link", { name: "地図で見る（1施設）" });
  await expect(mapLink).toHaveAttribute("href", "/map?q=Marker");
  expect(generatedRequests).toEqual(["search-index.json"]);

  await mapLink.click();
  await expect(page.locator("[data-place-id]")).toHaveCount(1);
  await expect(page.locator('[data-place-id="mapped"]')).toBeVisible();
  expect(generatedRequests.slice(1).sort()).toEqual(["places.geojson", "places.json"]);

  await page.goBack();
  await expect(mapLink).toBeVisible();
  expect(generatedRequests.slice().sort()).toEqual(["places.geojson", "places.json", "search-index.json"]);
});

test("a legacy unmarked search index retains the map link during rollout", async ({ page }) => {
  const requests = await routeCompatibilitySnapshot(page, "legacy");
  await page.goto("/search?type=place&category=aed");
  await expect(page.locator(".place-card")).toHaveCount(2);
  const mapLink = page.getByRole("link", { name: "地図で見る（2施設）" });
  await expect(mapLink).toHaveAttribute("href", "/map?category=aed");
  expect(requests.slice().sort()).toEqual(["places.geojson", "places.json", "search-index.json"]);

  await mapLink.click();
  await expect(page.locator("[data-place-id]")).toHaveCount(2);
  expect(requests.slice().sort()).toEqual(["places.geojson", "places.json", "search-index.json"]);
});

test("marked zero-eligible results and unmarked news results do not load map data", async ({ page }) => {
  const markedRequests = await routeCompatibilitySnapshot(page, "marked");
  await page.goto("/search?type=place&category=aed");
  await expect(page.locator(".place-card")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /地図で見る/ })).toHaveCount(0);
  expect(markedRequests).toEqual(["search-index.json"]);

  await page.unroute("**/generated/*");
  const legacyRequests = await routeCompatibilitySnapshot(page, "legacy");
  await page.goto("/search?type=news&q=Music");
  await expect(page.locator(".news-card")).toHaveCount(1);
  await expect(page.locator(".place-card")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /地図で見る/ })).toHaveCount(0);
  expect(legacyRequests).toEqual(["search-index.json"]);
});

async function routeCompatibilitySnapshot(page: Page, mode: "legacy" | "marked"): Promise<string[]> {
  const directory = resolve("tests/fixtures/generated");
  const fixture: SearchIndexData = JSON.parse(await readFile(join(directory, "search-index.json"), "utf8"));
  const index: SearchIndexData = {
    generated_at: fixture.generated_at,
    ...(mode === "marked" ? { mapEligibilityIndexed: true } : {}),
    items: fixture.items
      .map(({ mapEligible: _mapEligible, ...item }) => item)
      .concat({ id: "music", type: "news", name: "Music News", category: "event", categoryLabel: "Event", keywords: "music" })
  };
  const requests: string[] = [];
  await page.route("**/generated/*", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    requests.push(name);
    if (name === "search-index.json") return route.fulfill({ json: index });
    if (name === "places.json" || name === "places.geojson") return route.fulfill({ path: join(directory, name) });
    return route.abort();
  });
  return requests;
}
