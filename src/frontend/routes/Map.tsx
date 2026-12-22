import { useQuery } from "@tanstack/react-query";
import { ChevronRight, List, Map as MapIcon, MapPin, Phone } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { centralLibraryAed } from "../../shared/aedLocations";
import { mapEligiblePlaceIds } from "../../shared/placeMap";
import type { FeatureCollection, Place, PlaceListData, SearchIndexData } from "../../shared/types";
import MapCanvas from "../components/MapCanvas";
import { PlaceDetailSheet } from "../components/PlaceDetailSheet";
import { CardSkeleton, EmptyState, SectionError } from "../components/Section";
import { placeCategories } from "../lib/constants";
import { formatPlaceCategory } from "../lib/format";
import { searchLocalItems } from "../lib/localSearch";
import { largestUncoveredRect, type SafeRect } from "../lib/mapSafeArea";
import { filterMapFeatures, placeMatchesCategory } from "../lib/placeMatching";
import { generatedFiles, getGeneratedJson } from "../lib/staticDataClient";
import { EMPTY_PREPARED_SEARCH_INDEX, prepareSearchIndex } from "../lib/searchMatcher";
import "../styles/map-desk.css";

const mapListPageSize = 60;
type MapView = "list" | "map";

export default function MapPage() {
  const [params, setParams] = useSearchParams();
  const query = (params.get("q") ?? "").trim();
  const hasQuery = Boolean(query);
  const category = resolveCategory(params.get("category"));
  const view = resolveView(params.get("view"));
  const requestedSelection = params.get("selected") ?? undefined;
  const [visibleListCount, setVisibleListCount] = useState(mapListPageSize);
  const selectedHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pendingSelectionFocusRef = useRef<string | null>(null);
  const selectionOriginRef = useRef<HTMLButtonElement | null>(null);
  const mapListPanelRef = useRef<HTMLElement | null>(null);
  const mapStageRef = useRef<HTMLDivElement | null>(null);
  const mapDetailRef = useRef<HTMLDivElement | null>(null);
  const [mapSafeRect, setMapSafeRect] = useState<SafeRect | undefined>();
  const [mapLayoutVersion, setMapLayoutVersion] = useState(0);

  const geoQuery = useQuery({
    queryKey: ["places.geojson"],
    queryFn: () => getGeneratedJson<FeatureCollection>(generatedFiles.geojson)
  });
  const placesQuery = useQuery({
    queryKey: ["places"],
    queryFn: () => getGeneratedJson<PlaceListData>(generatedFiles.places)
  });
  const indexQuery = useQuery({
    queryKey: ["search-index"],
    queryFn: () => getGeneratedJson<SearchIndexData>(generatedFiles.searchIndex),
    enabled: hasQuery
  });
  const indexItems = hasQuery ? indexQuery.data?.items : undefined;
  const preparedSearchIndex = useMemo(
    () => indexItems ? prepareSearchIndex(indexItems) : EMPTY_PREPARED_SEARCH_INDEX,
    [indexItems]
  );

  const matchingIds = useMemo(() => {
    const places = placesQuery.data?.places ?? [];
    const geojson = geoQuery.data;
    if (!geojson) return new Set<string>();
    const eligible = mapEligiblePlaceIds(places, geojson);
    const searchIds = hasQuery
      ? new Set(searchLocalItems(query, preparedSearchIndex, { type: "place" }).map((result) => result.item.id))
      : null;
    const categoryPlaces = new Set(places.filter((place) => placeMatchesCategory(place, category)).map((place) => place.id));
    const categoryFeatures = new Set(filterMapFeatures(geojson, category, eligible).map((feature) => String(feature.id)));
    return new Set(
      Array.from(eligible).filter((id) => categoryPlaces.has(id) && categoryFeatures.has(id) && (!searchIds || searchIds.has(id)))
    );
  }, [category, geoQuery.data, hasQuery, placesQuery.data?.places, preparedSearchIndex, query]);

  const filteredPlaces = useMemo(
    () => (placesQuery.data?.places ?? []).filter((place) => matchingIds.has(place.id)),
    [matchingIds, placesQuery.data?.places]
  );
  const filteredFeatures = useMemo(
    () => (geoQuery.data ? filterMapFeatures(geoQuery.data, "all", matchingIds) : []),
    [geoQuery.data, matchingIds]
  );
  const selectedId = category === "aed" && requestedSelection === centralLibraryAed.facilityId &&
    !matchingIds.has(requestedSelection) && matchingIds.has(centralLibraryAed.aedId)
    ? centralLibraryAed.aedId
    : requestedSelection;
  const selectedPlace = filteredPlaces.find((place) => place.id === selectedId);
  const visiblePlaces = filteredPlaces.slice(0, visibleListCount);
  const loading = geoQuery.isLoading || placesQuery.isLoading || (hasQuery && indexQuery.isLoading);
  const failed = geoQuery.isError || placesQuery.isError || (hasQuery && indexQuery.isError);

  useEffect(() => setVisibleListCount(mapListPageSize), [category, query]);
  useEffect(() => {
    if (selectedPlace && view === "map" && pendingSelectionFocusRef.current === selectedPlace.id) {
      const frame = requestAnimationFrame(() => {
        pendingSelectionFocusRef.current = null;
        selectedHeadingRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    if (!selectedId && selectionOriginRef.current) {
      selectionOriginRef.current.focus();
      selectionOriginRef.current = null;
    }
  }, [selectedId, selectedPlace, view]);

  useEffect(() => {
    const panel = mapListPanelRef.current;
    if (!panel) {
      return;
    }

    const updateAvailableHeight = () => {
      if (window.innerWidth >= 960 || view !== "list") {
        panel.style.removeProperty("--map-list-available-height");
        return;
      }

      const navigation = document.querySelector<HTMLElement>(".bottom-nav");
      const navigationHeight = navigation && getComputedStyle(navigation).position === "fixed"
        ? navigation.getBoundingClientRect().height
        : 0;
      const availableHeight = Math.max(140, window.innerHeight - panel.getBoundingClientRect().top - navigationHeight - 4);
      panel.style.setProperty("--map-list-available-height", `${availableHeight}px`);
    };

    updateAvailableHeight();
    window.addEventListener("resize", updateAvailableHeight);
    return () => window.removeEventListener("resize", updateAvailableHeight);
  }, [matchingIds.size, view]);

  useLayoutEffect(() => {
    const stage = mapStageRef.current;
    if (!stage || !selectedId || view !== "map") {
      setMapSafeRect(undefined);
      return;
    }

    const mapElement = stage.querySelector<HTMLElement>(".map-canvas");
    if (!mapElement) {
      return;
    }

    const updateSafeRect = () => {
      const mapRect = mapElement.getBoundingClientRect();
      const obstacleElements = [
        mapDetailRef.current,
        stage.querySelector<HTMLElement>(".map-stage__notice"),
        ...Array.from(stage.querySelectorAll<HTMLElement>(".leaflet-control-zoom, .leaflet-control-attribution")),
        document.querySelector<HTMLElement>(".bottom-nav")
      ];
      const obstacles = obstacleElements
        .map((element) => element?.getBoundingClientRect())
        .filter((rect): rect is DOMRect => Boolean(rect && rect.width > 0 && rect.height > 0))
        .map((rect) => ({
          left: rect.left - mapRect.left,
          top: rect.top - mapRect.top,
          right: rect.right - mapRect.left,
          bottom: rect.bottom - mapRect.top
        }))
        .filter((rect) => rect.right > 0 && rect.left < mapRect.width && rect.bottom > 0 && rect.top < mapRect.height);

      const nextRect = largestUncoveredRect(mapRect.width, mapRect.height, obstacles, mapMarkerClearance);
      setMapSafeRect((current) => sameSafeRect(current, nextRect) ? current : nextRect);
    };

    updateSafeRect();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateSafeRect);
    resizeObserver?.observe(stage);
    resizeObserver?.observe(mapElement);
    if (mapDetailRef.current) {
      resizeObserver?.observe(mapDetailRef.current);
    }
    window.addEventListener("resize", updateSafeRect);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateSafeRect);
    };
  }, [mapLayoutVersion, selectedId, selectedPlace, view]);

  const updateParams = useCallback((updates: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setParams(next);
  }, [params, setParams]);

  const handleSelect = useCallback((id: string, origin?: HTMLButtonElement) => {
    selectionOriginRef.current = origin ?? null;
    pendingSelectionFocusRef.current = id;
    updateParams({ selected: id, view: "map" });
  }, [updateParams]);
  const handleCloseDetail = useCallback(() => {
    const fromList = Boolean(selectionOriginRef.current);
    updateParams({ selected: undefined, view: fromList ? "list" : "map" });
    if (!fromList) mapStageRef.current?.querySelector<HTMLElement>(".map-canvas")?.focus();
  }, [updateParams]);

  const changeFilter = (nextCategory: string, nextQuery = query) => {
    selectionOriginRef.current = null;
    updateParams({ category: nextCategory === "all" ? undefined : nextCategory, q: nextQuery, selected: undefined });
  };

  return (
    <div className="page page--map">
      <header className="compact-head map-desk">
        {query ? (
          <div className="map-desk__title">
            <h1>「{query}」の施設</h1>
            <button type="button" onClick={() => changeFilter(category, "")}>検索語を解除</button>
          </div>
        ) : <h1 className="sr-only">地図</h1>}
        <div className="map-filter-bar">
          <label htmlFor="map-category">カテゴリで絞り込む</label>
          <select id="map-category" value={category} onChange={(event) => changeFilter(event.target.value)}>
            {placeCategories.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
          <p role="status">
            {loading ? "読み込み中…" : failed ? null : (
              <><strong>{matchingIds.size.toLocaleString("ja-JP")}</strong>施設{visiblePlaces.length < matchingIds.size ? "が該当" : "を表示しています。"}</>
            )}
          </p>
          <div className="map-view-switch" role="group" aria-label="表示方法">
            <button type="button" className={view === "list" ? "is-active" : ""} aria-pressed={view === "list"} onClick={() => updateParams({ view: "list", selected: undefined })}><List aria-hidden="true" size={17} />一覧</button>
            <button type="button" className={view === "map" ? "is-active" : ""} aria-pressed={view === "map"} onClick={() => updateParams({ view: "map" })}><MapIcon aria-hidden="true" size={17} />地図</button>
          </div>
        </div>
      </header>

      {loading ? <CardSkeleton /> : null}
      {failed ? <SectionError message="施設データを取得できませんでした。" /> : null}
      {!loading && !failed && matchingIds.size === 0 ? (
        <EmptyState title="該当する施設がありません">
          {query || category !== "all" ? (
            <button className="map-reset" type="button" onClick={() => changeFilter("all", "")}>すべての施設を表示</button>
          ) : null}
        </EmptyState>
      ) : null}

      {matchingIds.size > 0 ? (
        <div className={`map-layout map-layout--${view}`}>
          <div className="map-layout__map">
            <div ref={mapStageRef} className="map-stage">
              <MapCanvas collection={{ type: "FeatureCollection", features: filteredFeatures }} category="all" selectedId={selectedId} onSelect={handleSelect} active={view === "map"} safeRect={mapSafeRect} onMapReady={() => setMapLayoutVersion((version) => version + 1)} />
              <p className="map-stage__notice">施設の位置は目安です。</p>
              {selectedId ? (
                <div ref={mapDetailRef} className="map-detail-popover">
                  <PlaceDetailSheet place={selectedPlace} isLoading={placesQuery.isLoading} errorMessage={selectedPlace ? undefined : "地点の詳細を取得できませんでした。"} onClose={handleCloseDetail} variant="compact" headingRef={selectedHeadingRef} />
                </div>
              ) : null}
            </div>
          </div>
          <aside ref={mapListPanelRef} className="map-list-panel" aria-label="施設一覧">
            <div className="map-list-panel__head">
              <h2>施設一覧</h2>
              {visiblePlaces.length < filteredPlaces.length ? <p>{visiblePlaces.length.toLocaleString("ja-JP")}件まで表示</p> : null}
            </div>
            <div className="map-place-list">
              {visiblePlaces.map((place) => (
                <MapPlaceRow key={place.id} place={place} selected={selectedId === place.id} onSelect={(button) => handleSelect(place.id, button)} />
              ))}
            </div>
            {visibleListCount < filteredPlaces.length ? <button type="button" className="load-more-button" onClick={() => setVisibleListCount((count) => count + mapListPageSize)}>さらに表示</button> : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

const mapMarkerClearance = 24;

function sameSafeRect(left: SafeRect | undefined, right: SafeRect | undefined): boolean {
  if (!left || !right) {
    return left === right;
  }
  return left.left === right.left && left.top === right.top && left.right === right.right && left.bottom === right.bottom;
}

function MapPlaceRow({ place, selected, onSelect }: { place: Place; selected: boolean; onSelect: (button: HTMLButtonElement) => void }) {
  return (
    <button type="button" data-place-id={place.id} className={`map-place-select${selected ? " is-selected" : ""}`} aria-pressed={selected} onClick={(event) => onSelect(event.currentTarget)}>
      <span className="card-kicker">
        <span className="category-badge" data-category={place.subcategory ?? place.category}>{formatPlaceCategory(place.categoryLabel)}</span>
      </span>
      <span className="map-place-select__name">{place.name}<ChevronRight aria-hidden="true" size={17} /></span>
      {place.address ? <span className="card-line"><MapPin aria-hidden="true" size={16} />{place.address}</span> : null}
      {place.phone ? <span className="card-line"><Phone aria-hidden="true" size={16} />{place.phone}</span> : null}
    </button>
  );
}

function resolveCategory(value: string | null): string {
  return placeCategories.some((item) => item.id === value) ? value ?? "all" : "all";
}

function resolveView(value: string | null): MapView {
  return value === "map" ? "map" : "list";
}
