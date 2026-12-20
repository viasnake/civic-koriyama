import type { ReactNode } from "react";
import { useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BottomNav } from "./BottomNav";

type AppShellProps = {
  children: ReactNode;
};

const navItems = [
  { to: "/", label: "ホーム" },
  { to: "/search", label: "探す" },
  { to: "/map", label: "地図" },
  { to: "/news", label: "お知らせ" }
] as const;

const defaultSiteUrl = "https://civic-koriyama.alflag.org";
const configuredSiteUrl = normalizeSiteUrl(import.meta.env.VITE_SITE_URL) ?? defaultSiteUrl;

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  useEffect(() => {
    const meta = routeDocumentMeta(location.pathname);
    const canonicalUrl = absoluteSiteUrl(location.pathname);
    const imageUrl = absoluteSiteUrl("/og-image.svg");
    document.title = meta.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", meta.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonicalUrl);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", meta.title);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", canonicalUrl);
    document.querySelector('meta[property="og:image"]')?.setAttribute("content", imageUrl);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", meta.description);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute("content", imageUrl);
    const structuredData = document.getElementById("website-structured-data");
    if (structuredData) {
      structuredData.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "Civic Koriyama",
        alternateName: "郡山市の施設・お知らせ検索",
        url: absoluteSiteUrl("/"),
        potentialAction: {
          "@type": "SearchAction",
          target: `${absoluteSiteUrl("/search")}?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      });
    }
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#content">
        本文へ
      </a>
      <header className="site-header">
        <div className="site-header__inner">
          <nav className="desktop-nav" aria-label="主要ナビゲーション">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) => `desktop-nav__item${isActive ? " is-active" : ""}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="content" className="app-main">
        <div key={location.pathname} className="route-stage">
          {children}
        </div>
      </main>
      <footer className="site-footer" aria-label="サイト情報">
        <div className="site-footer__inner">
          <p className="site-footer__notice">© 2026 Civic Koriyama</p>
          <div className="site-footer__links">
            <a href="https://www.city.koriyama.lg.jp/" target="_blank" rel="noreferrer">
              郡山市公式サイト
              <span className="sr-only">（新しいタブで開きます）</span>
            </a>
            <Link to="/about">このサイトについて</Link>
          </div>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}

function routeDocumentMeta(pathname: string) {
  if (pathname === "/search") {
    return {
      title: "郡山市の情報を探す | Civic Koriyama",
      description: "郡山市の手続き、くらしのお知らせ、施設情報を検索できます。"
    };
  }
  if (pathname === "/news") {
    return {
      title: "郡山市のお知らせ | Civic Koriyama",
      description: "郡山市のお知らせをカテゴリ別に確認できます。非公式の市民向けデータサイトです。"
    };
  }
  if (pathname === "/map") {
    return {
      title: "郡山市の施設マップ | Civic Koriyama",
      description: "郡山市内の施設情報を地図で確認できます。"
    };
  }
  if (pathname.startsWith("/place/")) {
    return {
      title: "郡山市の施設詳細 | Civic Koriyama",
      description: "郡山市内の施設情報を確認できます。訪問前に公式情報も確認してください。"
    };
  }
  if (pathname === "/about") {
    return {
      title: "このサイトについて | Civic Koriyama",
      description: "Civic Koriyamaのデータ利用、非公式サイトとしての位置づけ、確認方法について。"
    };
  }

  return {
    title: "郡山市の施設・お知らせ検索 | Civic Koriyama",
    description: "郡山市の手続き、くらしのお知らせ、施設情報を探せる非公式の市民向けデータサイトです。"
  };
}

function normalizeSiteUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  return value.replace(/\/+$/, "");
}

function absoluteSiteUrl(pathname: string): string {
  const origin = configuredSiteUrl ?? window.location.origin;
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;

  return `${origin}${path}`;
}
