import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { NewsEntry, NewsListData } from "../../shared/types";
import { mergeAnnouncements, newsDateKey, newsDateLabel } from "../../shared/announcements";
import { NewsCard } from "../components/NewsCard";
import { CardSkeleton, Section, SectionError } from "../components/Section";
import { newsCategories } from "../lib/constants";
import { generatedFiles, getGeneratedJson } from "../lib/staticDataClient";

import "../styles/reading-desk.css";

const newsPageSize = 24;

export default function News() {
  const [params, setParams] = useSearchParams();
  const requestedCategory = params.get("category") ?? "all";
  const category = newsCategories.some((item) => item.id === requestedCategory) ? requestedCategory : "all";
  const categoryLabel = newsCategories.find((item) => item.id === category)?.label ?? "すべて";
  const newsQuery = useQuery({
    queryKey: ["news"],
    queryFn: () => getGeneratedJson<NewsListData>(generatedFiles.news)
  });
  const allEntries = useMemo(() => mergeAnnouncements(newsQuery.data?.entries ?? []), [newsQuery.data]);
  const categories = newsCategories.map((item) => ({
    ...item,
    count: newsQuery.data ? filterNews(allEntries, item.id).length.toLocaleString("ja-JP") : null
  }));
  const selectCategory = (id: string) => {
    if (category === id) return;
    setParams(id === "all" ? {} : { category: id });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="page page--news">
      <h1 className="sr-only">お知らせ</h1>

      <div className="news-desk">
        <div className="news-category-control">
          <label htmlFor="news-category">カテゴリで絞り込む</label>
          <select id="news-category" value={category} onChange={(event) => selectCategory(event.target.value)}>
            {categories.map((item) => (
              <option value={item.id} key={item.id}>{item.label}{item.count && `（${item.count}件）`}</option>
            ))}
          </select>
          <div className="news-category-tabs" role="group" aria-label="お知らせカテゴリ">
            {categories.map((item) => (
              <button
                type="button"
                aria-pressed={category === item.id}
                key={item.id}
                onClick={() => selectCategory(item.id)}
              >
                {item.label}
                {item.count && <span>{item.count}<span className="sr-only">件</span></span>}
              </button>
            ))}
          </div>
        </div>

        {newsQuery.isLoading ? <CardSkeleton /> : newsQuery.isError ? (
          <SectionError message="お知らせを取得できませんでした。公式サイトで最新情報を確認してください。" />
        ) : (
          <NewsFeed key={category} label={categoryLabel} entries={filterNews(allEntries, category)} />
        )}
      </div>
    </div>
  );
}

function NewsFeed({ label, entries }: { label: string; entries: NewsEntry[] }) {
  const [visibleCount, setVisibleCount] = useState(newsPageSize);
  const groups = groupNewsByDate(entries.slice(0, visibleCount));
  const latestYear = groups.find((group) => group.id !== "unknown")?.id.slice(0, 4);

  return (
    <Section
      className="news-feed"
      title={`${label}のお知らせ ${entries.length.toLocaleString("ja-JP")}件`}
      action={<a className="section-link" href="https://www.city.koriyama.lg.jp/" target="_blank" rel="noreferrer">
        公式サイト<span className="sr-only">（新しいタブで開きます）</span>
        <ExternalLink aria-hidden="true" size={15} />
      </a>}
    >
      {groups.length === 0 ? (
        <div className="empty-state">
          <strong>このカテゴリのお知らせはありません</strong>
          <p>別のカテゴリを選ぶか、公式サイトを確認してください。</p>
        </div>
      ) : null}
      {groups.map((group) => (
        <section className="news-date-group" key={group.id} aria-labelledby={`news-date-${group.id}`}>
          <h3 id={`news-date-${group.id}`}>
            {group.id === "unknown" ? group.label : (
              <time dateTime={group.id}>
                <span className="sr-only">{group.label}</span>
                <span aria-hidden="true">{displayNewsDate(group.id, latestYear)}</span>
              </time>
            )}
          </h3>
          <div className="news-date-group__items">
            {group.entries.map((entry) => <NewsCard key={entry.id} entry={entry} showDate={false} />)}
          </div>
        </section>
      ))}
      {visibleCount < entries.length ? (
        <button type="button" className="load-more-button" onClick={() => setVisibleCount((count) => count + newsPageSize)}>
          さらに表示（残り{entries.length - visibleCount}件）
        </button>
      ) : null}
    </Section>
  );
}

function filterNews(entries: NewsEntry[], category: string): NewsEntry[] {
  return category === "all" ? entries : entries.filter((entry) => entry.category === category);
}

function displayNewsDate(key: string, latestYear: string | undefined): string {
  const [year, month, day] = key.split("-");
  return `${year === latestYear ? "" : `${year}年`}${Number(month)}月${Number(day)}日`;
}

type NewsDateGroup = { id: string; label: string; entries: NewsEntry[] };

function groupNewsByDate(entries: NewsEntry[]): NewsDateGroup[] {
  const groups = new Map<string, NewsDateGroup>();
  entries.forEach((entry) => {
    const id = newsDateKey(entry.publishedAt);
    const group = groups.get(id) ?? { id, label: newsDateLabel(entry.publishedAt), entries: [] };
    group.entries.push(entry);
    groups.set(id, group);
  });
  return Array.from(groups.values());
}
