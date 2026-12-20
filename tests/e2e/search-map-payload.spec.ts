import { expect, test } from "@playwright/test";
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
  await promisify(execFile)(process.execPath, [
    resolve("node_modules/tsx/dist/cli.mjs"), resolve("scripts/build-search-index.ts")
  ], { cwd });
  const index: SearchIndexData = JSON.parse(await readFile(join(directory, "search-index.json"), "utf8"));
  expect(index.items.map(({ id, mapEligible }) => [id, mapEligible])).toEqual([
    ["no-feature", undefined], ["no-coordinates", undefined], ["mapped", true], ["news", undefined]
  ]);
  data["search-index.json"] = index;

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
