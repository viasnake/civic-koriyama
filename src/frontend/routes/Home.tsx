import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { announcementIdentity, mergeAnnouncements, newsDateKey } from "../../shared/announcements";
import type { HomeData, NewsEntry } from "../../shared/types";
import { SearchBox } from "../components/SearchBox";
import { SectionError } from "../components/Section";
import { generatedFiles, getGeneratedJson } from "../lib/staticDataClient";
import "../styles/civic-desk.css";

const topics = [
  { label: "住民票・証明書", query: "住民票" },
  { label: "ごみ・分別", query: "ごみ" },
  { label: "子育て", query: "子育て" }
] as const;

const mapCategories = [
  { label: "AED", id: "aed" },
  { label: "公衆トイレ", id: "public_toilets" },
  { label: "Wi-Fi", id: "public_wifi" }
] as const;

export default function Home() {
  const navigate = useNavigate();
  const homeQuery = useQuery({
    queryKey: ["home"],
    queryFn: () => getGeneratedJson<HomeData>(generatedFiles.home),
    staleTime: 5 * 60_000
  });
  const latest = mergeAnnouncements(homeQuery.data?.news ?? []).slice(0, 6);

  return (
    <div className="page civic-desk">
      <header className="civic-desk__heading">
        <h1 className="sr-only">郡山市の生活情報</h1>
        <SearchBox placeholder="施設名・キーワード" onSearch={(query) => query && navigate(`/search?q=${encodeURIComponent(query)}`)} />
      </header>

      <nav className="civic-directory" aria-label="暮らしの索引">
        <h2 className="sr-only">暮らしの手続き</h2>
        <ul className="civic-directory__topics">
          {topics.map(({ label, query }) => (
            <li key={query}>
              <Link to={`/search?q=${encodeURIComponent(query)}`}>
                {label}
                <ArrowRight className="civic-directory__arrow" size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="civic-directory__map">
          <Link to="/map?view=map" className="civic-directory__map-title">
            施設マップ
            <ArrowRight className="civic-directory__arrow" size={17} aria-hidden="true" />
          </Link>
          <ul aria-label="地図で見る施設の種類">
            {mapCategories.map(({ label, id }) => (
              <li key={id}><Link to={`/map?category=${id}&view=map`}>{label}</Link></li>
            ))}
          </ul>
        </div>
      </nav>

      <section className="civic-bulletin" aria-labelledby="civic-bulletin-title">
        <div className="civic-bulletin__head">
          <h2 id="civic-bulletin-title">お知らせ</h2>
          <Link className="civic-bulletin__all" to="/news">すべて見る<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        {homeQuery.isLoading ? <p role="status">お知らせを読み込み中…</p> : null}
        {homeQuery.isError ? <SectionError message="お知らせを取得できませんでした。公式サイトで最新情報を確認してください。" /> : null}
        {homeQuery.data && latest.length === 0 ? <p>現在、掲載できるお知らせはありません。</p> : null}
        {latest.length > 0 && <NoticeList entries={latest} />}
      </section>
    </div>
  );
}

function NoticeList({ entries }: { entries: NewsEntry[] }) {
  return (
    <ul className="civic-notices">
      {entries.map((entry) => {
        const date = newsDateKey(entry.publishedAt);
        const isExternal = !entry.link.startsWith("/");
        const content = <>
          <span className="civic-notice__meta">
            {date === "unknown" ? <span>日付なし</span> : (
              <time dateTime={date} aria-label={date}>{date.slice(5).replace("-", "/")}</time>
            )}
            <span className="category-badge" data-category={entry.category}>{entry.categoryLabel}</span>
          </span>
          <span className="civic-notice__title">{entry.title}</span>
          {isExternal ? <><span className="sr-only">（新しいタブで開きます）</span><ArrowUpRight size={16} aria-hidden="true" /></>
            : <ArrowRight size={16} aria-hidden="true" />}
        </>;
        return (
          <li key={announcementIdentity(entry)}>
            {isExternal ? <a href={entry.link} target="_blank" rel="noreferrer">{content}</a> : <Link to={entry.link}>{content}</Link>}
          </li>
        );
      })}
    </ul>
  );
}
