import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Map as MapIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { mapEligiblePlaceIds } from "../../shared/placeMap";
import type { FeatureCollection, PlaceListData, SearchIndexData } from "../../shared/types";
import { OfficialSearchResults } from "../components/OfficialSiteSearch";
import { CardSkeleton, EmptyState, Section, SectionError } from "../components/Section";
import { SearchResultCard } from "../components/SearchResultCard";
import { SearchBox } from "../components/SearchBox";
import { placeCategories } from "../lib/constants";
import { type LocalSearchResult, type SearchResultType, searchLocalItems } from "../lib/localSearch";
import { searchConfig } from "../lib/searchConfig";
import { EMPTY_PREPARED_SEARCH_INDEX, prepareSearchIndex } from "../lib/searchMatcher";
import { generatedFiles, getGeneratedJson } from "../lib/staticDataClient";

import "../styles/reading-desk.css";

const resultPageSize = 10;
const searchScopes = [
  { id: "all", label: "すべて" },
  { id: "place", label: "施設" },
  { id: "news", label: "お知らせ" }
] as const;

export default function SearchPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const query = (params.get("q") ?? "").trim();
  const category = resolvePlaceCategory(params.get("category"));
  const resultType = resolveResultType(params.get("type"));
  const hasSearch = Boolean(query || category);
  const indexQuery = useQuery({
    queryKey: ["search-index"],
    queryFn: () => getGeneratedJson<SearchIndexData>(generatedFiles.searchIndex),
    enabled: hasSearch
  });
  const preparedSearchIndex = useMemo(
    () => indexQuery.data?.items ? prepareSearchIndex(indexQuery.data.items) : EMPTY_PREPARED_SEARCH_INDEX,
    [indexQuery.data?.items]
  );
  const matches = useMemo(
    () => searchLocalItems(query, preparedSearchIndex, { category: category ?? undefined }),
    [category, preparedSearchIndex, query]
  );
  const items = useMemo(
    () => resultType === "all" ? matches : matches.filter(({ item }) => item.type === resultType),
    [matches, resultType]
  );
  // During deployment an older, unmarked index may still be served.
  const legacyMapCount = indexQuery.data?.mapEligibilityIndexed !== true && items.some(({ item }) => item.type === "place");
  const placesQuery = useQuery({
    queryKey: ["places"],
    queryFn: () => getGeneratedJson<PlaceListData>(generatedFiles.places),
    enabled: legacyMapCount
  });
  const geoQuery = useQuery({
    queryKey: ["places.geojson"],
    queryFn: () => getGeneratedJson<FeatureCollection>(generatedFiles.geojson),
    enabled: legacyMapCount
  });
  const mapCount = useMemo(() => {
    if (!legacyMapCount) return items.filter(({ item }) => item.type === "place" && item.mapEligible === true).length;
    if (!placesQuery.data || !geoQuery.data) return 0;

    const eligibleIds = mapEligiblePlaceIds(placesQuery.data.places, geoQuery.data);
    return items.filter(({ item }) => item.type === "place" && eligibleIds.has(item.id)).length;
  }, [geoQuery.data, items, legacyMapCount, placesQuery.data]);
  const mapPath = `/map?${new URLSearchParams({ ...(query ? { q: query } : {}), ...(category ? { category } : {}) }).toString()}`;
  const setQuery = (nextQuery: string) => {
    const next = new URLSearchParams();
    if (nextQuery.trim()) next.set("q", nextQuery.trim());
    if (category) next.set("category", category);
    navigate(next.toString() ? `/search?${next.toString()}` : "/search");
  };

  return (
    <div className="page page--search">
      <header className="compact-head query-desk">
        <h1 className="sr-only">検索</h1>
        <SearchBox defaultValue={query} placeholder="施設名、住所、キーワード" onSearch={setQuery} />
        {category ? (
          <div className="active-filter" role="status">
            <span>施設カテゴリ</span>
            <strong>{placeCategories.find((item) => item.id === category)?.label}</strong>
            <Link to={query ? `/search?q=${encodeURIComponent(query)}` : "/search"}>解除</Link>
          </div>
        ) : query && indexQuery.data ? (
          <nav className="search-scopes" aria-label="検索対象">
            {searchScopes.map(({ id, label }) => (
              <Link
                key={id}
                to={`/search?${new URLSearchParams({ q: query, ...(id === "all" ? {} : { type: id }) })}`}
                aria-current={resultType === id ? "page" : undefined}
              >
                {label}
                <span>{id === "all" ? matches.length : matches.filter(({ item }) => item.type === id).length}</span>
              </Link>
            ))}
          </nav>
        ) : null}
      </header>

      {hasSearch && indexQuery.isLoading ? <CardSkeleton /> : null}
      {hasSearch && indexQuery.isError ? (
        <SectionError message="検索結果を取得できませんでした。時間をおいて再度お試しください。" />
      ) : null}
      {hasSearch && indexQuery.isSuccess ? (
        <Section
          className={category && !query ? "result-list result-list--directory" : "result-list"}
          title={`関連する情報 ${items.length}件`}
          action={mapCount > 0 ? <Link to={mapPath} className="section-link"><MapIcon aria-hidden="true" size={16} />地図で見る（{mapCount}施設）</Link> : null}
        >
          {items.length > 0 ? (
            <RankedResults key={params.toString()} items={items} />
          ) : (
            <EmptyState title="見つかりませんでした">
              {category || resultType !== "all" ? "絞り込みを解除するか、言葉を短くして検索してください。" : "言葉を短くするか、別の言葉で試してください。"}
            </EmptyState>
          )}
        </Section>
      ) : null}

      {searchConfig.programmableSearch.enabled && query ? (
        <Section className="official-source" title="郡山市公式サイト">
          <OfficialSearchResults cx={searchConfig.programmableSearch.cx} query={query} />
        </Section>
      ) : null}

      {!hasSearch || (indexQuery.isSuccess && items.length === 0) || indexQuery.isError ? (
        <Section title="一覧から探す" className="search-directory">
          <div className="search-directory__links">
            {placeCategories.filter(({ id }) => id !== "all").map(({ id, label }) => (
              <Link to={`/search?type=place&category=${id}`} key={id}>
                {label}
                <ArrowRight className="search-directory__arrow" aria-hidden="true" size={16} />
              </Link>
            ))}
            <Link to="/news">
              お知らせ一覧
              <ArrowRight className="search-directory__arrow" aria-hidden="true" size={16} />
            </Link>
          </div>
        </Section>
      ) : null}
    </div>
  );
}

function RankedResults({ items }: { items: LocalSearchResult[] }) {
  const [limit, setLimit] = useState(resultPageSize);
  return (
    <>
      <div className="result-list__items">
        {items.slice(0, limit).map((result) => <SearchResultCard key={`${result.item.type}:${result.item.id}`} result={result} />)}
      </div>
      {items.length > limit ? (
        <button type="button" className="load-more-button" onClick={() => setLimit(limit + resultPageSize)}>
          さらに表示（残り{items.length - limit}件）
        </button>
      ) : null}
    </>
  );
}

function resolveResultType(value: string | null): SearchResultType {
  return value === "place" || value === "news" ? value : "all";
}

function resolvePlaceCategory(value: string | null): string | null {
  return value && placeCategories.some((item) => item.id === value && item.id !== "all") ? value : null;
}
