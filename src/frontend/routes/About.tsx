import { useEffect, useRef } from "react";
import { ExternalLink } from "lucide-react";
import { Section } from "../components/Section";

export default function About() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="page page--about">
      <header className="compact-head">
        <h1 ref={heading} tabIndex={-1}>このサイトについて</h1>
        <p>Civic Koriyama は、郡山市の施設やお知らせを探せる非公式サイトです。</p>
      </header>
      <Section title="掲載情報">
        <p>郡山市の公開情報をもとに掲載しています。反映が遅れる場合があるため、最新の情報や手続きは郡山市公式サイトでご確認ください。</p>
        <a className="text-link" href="https://www.city.koriyama.lg.jp/" target="_blank" rel="noreferrer">
          郡山市公式サイト
          <span className="sr-only">（新しいタブで開きます）</span>
          <ExternalLink aria-hidden="true" size={16} />
        </a>
      </Section>
      <Section title="地図">
        <p>施設の位置は目安です。訪問前に施設の公式情報をご確認ください。</p>
      </Section>
    </div>
  );
}
