// 오늘의 교육뉴스: 교육 전문지가 공개한 RSS를 모아 키워드로 4개 탭에 나눈다.
// 기사 본문은 저장하거나 옮기지 않고 제목, 언론사, 시각, 원문 링크만 돌려준다.
import { json, type Env } from '../../server/env';

type Feed = { source: string; host: string; url: string; edu: boolean };
type Item = { title: string; link: string; source: string; date: string; text: string; edu: boolean };

const FEEDS: Feed[] = [
  { source: '에듀프레스', host: 'www.edupress.kr', url: 'https://www.edupress.kr/rss/allArticle.xml', edu: true },
  { source: '에듀인뉴스', host: 'www.eduinnews.co.kr', url: 'https://www.eduinnews.co.kr/rss/allArticle.xml', edu: true },
  { source: '교육플러스', host: 'www.edpl.co.kr', url: 'https://www.edpl.co.kr/rss/allArticle.xml', edu: true },
  // 장애 전문지: 교육·학교 관련 기사만 특수교육 탭에 쓴다.
  { source: '에이블뉴스', host: 'www.ablenews.co.kr', url: 'https://www.ablenews.co.kr/rss/allArticle.xml', edu: false },
];

const TABS: { key: string; label: string; pick: (i: Item) => boolean }[] = [
  { key: 'special', label: '특수교육', pick: (i) => (i.edu ? /특수|장애|통합교육/.test(i.title) : /특수|교육|학교|학생|교사/.test(i.title)) },
  { key: 'ai', label: 'AI교육', pick: (i) => i.edu && /AI|인공지능|디지털|에듀테크|코딩/.test(i.title) },
  { key: 'edu', label: '교육', pick: (i) => i.edu },
  { key: 'policy', label: '교원·학교 정책', pick: (i) => i.edu && /교원|교사|교육부|교육청|정책/.test(i.title) },
];

const PER_TAB = 5;
const DAYS = 14; // 특수교육 기사가 드물어 2주까지 본다

function decode(s: string) {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

const tag = (block: string, name: string) => block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '';

// '2026-12-07 14:05:00'(한국 시각)이나 RFC 날짜를 ISO로
function toIso(raw: string) {
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/);
  const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+09:00`) : new Date(raw);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

async function readFeed(f: Feed): Promise<Item[]> {
  try {
    const res = await fetch(f.url, { headers: { 'user-agent': 'ieum-gyomusil-news/1.0' }, cf: { cacheTtl: 1800, cacheEverything: true } });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, b]) => {
      const title = decode(tag(b, 'title'));
      const link = decode(tag(b, 'link'));
      const date = toIso(decode(tag(b, 'pubDate')));
      // 원문 링크는 그 언론사 주소일 때만 쓴다.
      let ok = false;
      try {
        const u = new URL(link);
        ok = u.protocol === 'https:' && u.host === f.host;
      } catch {
        ok = false;
      }
      if (!title || !ok || !date) return [];
      return [{ title, link, source: f.source, date, text: `${title} ${decode(tag(b, 'description')).slice(0, 300)}`, edu: f.edu }];
    });
  } catch {
    return [];
  }
}

// 한 언론사 기사만 몰리지 않게 언론사마다 2건까지 먼저 고르고, 모자라면 최신순으로 채운다.
function varied(items: Item[]) {
  const count = new Map<string, number>();
  const first = items.filter((i) => {
    const n = count.get(i.source) ?? 0;
    if (n >= 2) return false;
    count.set(i.source, n + 1);
    return true;
  });
  const rest = items.filter((i) => !first.includes(i));
  return [...first, ...rest].slice(0, PER_TAB).sort((a, b) => b.date.localeCompare(a.date));
}

export const onRequestGet: PagesFunction<Env> = async () => {
  const all = (await Promise.all(FEEDS.map(readFeed))).flat();
  if (all.length === 0) return json({ error: '뉴스를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }, 502);
  const since = Date.now() - DAYS * 86400_000;
  const seen = new Set<string>();
  const fresh = all
    .filter((i) => Date.parse(i.date) >= since && !seen.has(i.link) && seen.add(i.link))
    .sort((a, b) => b.date.localeCompare(a.date));

  const tabs = TABS.map((t) => ({
    key: t.key,
    label: t.label,
    items: varied(fresh.filter(t.pick)).map(({ title, link, source, date }) => ({ title, link, source, date })),
  }));
  return new Response(JSON.stringify({ tabs }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=1800' },
  });
};
