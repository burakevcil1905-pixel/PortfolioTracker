import crypto from 'crypto';
import { config } from '../config.js';
import { Asset, AssetCategory, NewsArticle } from '../types/index.js';
import { SwrCache } from './cache.js';

const newsCache = new SwrCache<NewsArticle[]>(50);

interface RawRssItem {
  title: string;
  link: string;
  pubDate: string;
  source: string;
  description: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRssXml(xml: string, fallbackSource: string): RawRssItem[] {
  const items: RawRssItem[] = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];

  for (const block of itemMatches) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);

    const rawTitle = titleMatch ? decodeHtmlEntities(titleMatch[1]) : '';
    if (!rawTitle) continue;

    // Google News puts "Headline - Publisher" in title
    let cleanTitle = rawTitle;
    let source = sourceMatch ? decodeHtmlEntities(sourceMatch[1]) : fallbackSource;
    const dashIdx = rawTitle.lastIndexOf(' - ');
    if (dashIdx > 20 && !sourceMatch) {
      source = rawTitle.slice(dashIdx + 3).trim();
      cleanTitle = rawTitle.slice(0, dashIdx).trim();
    } else if (dashIdx > 20 && source && rawTitle.endsWith(` - ${source}`)) {
      cleanTitle = rawTitle.slice(0, dashIdx).trim();
    }

    const link = linkMatch ? decodeHtmlEntities(linkMatch[1]) : 'https://news.google.com';
    const pubDate = dateMatch ? new Date(dateMatch[1]).toISOString() : new Date().toISOString();
    const description = descMatch ? decodeHtmlEntities(descMatch[1]) : cleanTitle;

    items.push({
      title: cleanTitle,
      link,
      pubDate: Number.isNaN(Date.parse(pubDate)) ? new Date().toISOString() : pubDate,
      source,
      description,
    });
  }

  return items;
}

async function fetchRssFeed(url: string, fallbackSource: string): Promise<RawRssItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; PortfolioTrackerBot/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssXml(xml, fallbackSource);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const POSITIVE_KEYWORDS = [
  'rekor', 'yükseliş', 'yükseldi', 'artış', 'arttı', 'ralli', 'kazanç', 'büyüme',
  'zirve', 'güçlü', 'onay', 'yatırım', 'kâr', 'surge', 'rally', 'record', 'gain',
  'jump', 'beat', 'soar', 'bullish', 'growth', 'high', 'upgrade', 'boost', 'outperform',
];

const NEGATIVE_KEYWORDS = [
  'düşüş', 'düştü', 'geriledi', 'satış', 'kayıp', 'kriz', 'enflasyon', 'faiz artışı',
  'risk', 'endişe', 'baskı', 'zarar', 'çöküş', 'drop', 'fall', 'plunge', 'slump',
  'crash', 'loss', 'bearish', 'warn', 'cut', 'decline', 'fear', 'downgrade', 'tariff',
];

function detectSentiment(text: string): 'positive' | 'negative' | 'neutral' {
  const lower = text.toLowerCase();
  let score = 0;
  for (const w of POSITIVE_KEYWORDS) if (lower.includes(w)) score++;
  for (const w of NEGATIVE_KEYWORDS) if (lower.includes(w)) score--;
  if (score > 0) return 'positive';
  if (score < 0) return 'negative';
  return 'neutral';
}

function buildAssetKeywords(assets: Asset[]): Array<{ symbol: string; category: AssetCategory; terms: string[] }> {
  const map: Array<{ symbol: string; category: AssetCategory; terms: string[] }> = [];

  for (const a of assets) {
    const sym = a.symbol.toUpperCase();
    const baseSym = sym.replace(/\.IS$/, '');
    const terms = new Set<string>([baseSym.toLowerCase(), a.name.toLowerCase()]);

    if (sym === 'BTC') ['bitcoin', 'btc', 'kripto'].forEach((t) => terms.add(t));
    if (sym === 'ETH') ['ethereum', 'eth', 'ether'].forEach((t) => terms.add(t));
    if (sym === 'SOL') ['solana', 'sol'].forEach((t) => terms.add(t));
    if (sym === 'AAPL') ['apple', 'iphone', 'aapl'].forEach((t) => terms.add(t));
    if (sym === 'NVDA') ['nvidia', 'nvda', 'yapay zeka çip', 'ai chip'].forEach((t) => terms.add(t));
    if (sym === 'THYAO.IS') ['türk hava yolları', 'thy', 'thyao', 'havacılık'].forEach((t) => terms.add(t));
    if (sym === 'ASELS.IS') ['aselsan', 'asels', 'savunma'].forEach((t) => terms.add(t));
    if (sym.startsWith('XAU')) ['altın', 'gold', 'ons', 'gram altın', 'çeyrek'].forEach((t) => terms.add(t));
    if (sym.startsWith('XAG')) ['gümüş', 'silver'].forEach((t) => terms.add(t));
    if (sym === 'USD') ['dolar', 'usd', 'fed', 'faiz', 'döviz'].forEach((t) => terms.add(t));
    if (sym === 'EUR') ['euro', 'ecb', 'avrupa merkez bankası'].forEach((t) => terms.add(t));
    if (a.category === 'real_estate') ['konut', 'gayrimenkul', 'emlak', 'kira', 'konut kredisi'].forEach((t) => terms.add(t));
    if (a.category === 'vehicle') ['otomobil', 'otomotiv', 'araç', 'ikinci el araç'].forEach((t) => terms.add(t));

    map.push({ symbol: sym, category: a.category, terms: Array.from(terms).filter((t) => t.length >= 3) });
  }
  return map;
}

function generatePerArticleAiInsight(
  title: string,
  sentiment: 'positive' | 'negative' | 'neutral',
  matchedSymbols: string[]
): string {
  const assetText =
    matchedSymbols.length > 0
      ? `Portföyünüzdeki ${matchedSymbols.slice(0, 3).join(', ')} varlıklarını doğrudan ilgilendiriyor.`
      : 'Küresel piyasa fiyatlamaları ve risk iştahı üzerinden dolaylı etki yaratabilir.';

  if (sentiment === 'positive') {
    return `Pozitif momentum sinyali: ${assetText} Kısa vadeli alım iştahını destekleyebilir.`;
  }
  if (sentiment === 'negative') {
    return `Volatilite ve baskı uyarısı: ${assetText} Risk yönetimine ve destek seviyelerine dikkat edilmeli.`;
  }
  return `Piyasa dengesi açısından izlenmeli: ${assetText}`;
}

/**
 * Fetches live global & Turkish financial news relevant to the user's current holdings
 * using batched parallel Google News RSS + Global Financial feeds (no API keys needed).
 */
export async function getPortfolioNews(assets: Asset[], forceRefresh = false): Promise<NewsArticle[]> {
  const holdingsSignature = assets
    .map((a) => a.symbol)
    .sort()
    .join(',');
  const cacheKey = `NEWS:${crypto.createHash('md5').update(holdingsSignature).digest('hex')}`;

  if (forceRefresh) {
    const fresh = await fetchAndScoreNews(assets);
    newsCache.set(cacheKey, fresh, config.newsCacheTtlMs, config.staleCacheTtlMs * 2);
    return fresh;
  }

  return newsCache.getOrFetch(
    cacheKey,
    () => fetchAndScoreNews(assets),
    config.newsCacheTtlMs,
    config.staleCacheTtlMs * 2
  );
}

async function fetchAndScoreNews(assets: Asset[]): Promise<NewsArticle[]> {
  const categories = new Set(assets.map((a) => a.category));

  // Build targeted RSS queries based on what the user actually holds
  const feeds: Array<{ url: string; source: string }> = [
    // Turkish & Global macro markets (always relevant)
    {
      url: 'https://news.google.com/rss/search?q=borsa+OR+alt%C4%B1n+OR+dolar+OR+piyasalar+when:2d&hl=tr&gl=TR&ceid=TR:tr',
      source: 'Global Piyasalar',
    },
    {
      url: 'https://news.google.com/rss/search?q=global+markets+OR+Fed+OR+gold+price+when:2d&hl=en-US&gl=US&ceid=US:en',
      source: 'Global Markets',
    },
  ];

  if (categories.has('crypto')) {
    feeds.push({
      url: 'https://news.google.com/rss/search?q=Bitcoin+OR+Ethereum+OR+Solana+OR+kripto+when:2d&hl=tr&gl=TR&ceid=TR:tr',
      source: 'Kripto Gündemi',
    });
  }

  if (categories.has('stock')) {
    const stockNames = assets
      .filter((a) => a.category === 'stock')
      .slice(0, 4)
      .map((a) => a.symbol.replace('.IS', ''))
      .join('+OR+');
    feeds.push({
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(stockNames || 'BIST Apple NVIDIA')}+hisse+OR+stock+when:3d&hl=tr&gl=TR&ceid=TR:tr`,
      source: 'Hisse & Borsa',
    });
  }

  if (categories.has('real_estate') || categories.has('vehicle')) {
    feeds.push({
      url: 'https://news.google.com/rss/search?q=konut+fiyatlar%C4%B1+OR+gayrimenkul+OR+otomobil+piyasas%C4%B1+when:5d&hl=tr&gl=TR&ceid=TR:tr',
      source: 'Gayrimenkul & Oto',
    });
  }

  const results = await Promise.all(feeds.map((f) => fetchRssFeed(f.url, f.source)));
  const allRaw = results.flat();

  const assetMatchers = buildAssetKeywords(assets);
  const seenTitles = new Set<string>();
  const articles: NewsArticle[] = [];

  const NON_FINANCIAL_NOISE = [
    'goal.com', 'futbol', 'maç', 'süper lig', 'galatasaray', 'fenerbahçe', 'beşiktaş',
    'madalya', 'altın kılıç', 'altın top', 'altın küre', 'altın portakal', 'oyuncu', 'dizi',
  ];

  for (const item of allRaw) {
    const normTitle = item.title.toLowerCase().slice(0, 65);
    if (seenTitles.has(normTitle)) continue;
    seenTitles.add(normTitle);

    const searchable = `${item.title} ${item.description} ${item.source}`.toLowerCase();
    if (NON_FINANCIAL_NOISE.some((noise) => searchable.includes(noise))) continue;
    const matchedSymbols = new Set<string>();
    const matchedCategories = new Set<AssetCategory>();

    for (const m of assetMatchers) {
      if (m.terms.some((t) => searchable.includes(t))) {
        matchedSymbols.add(m.symbol);
        matchedCategories.add(m.category);
      }
    }

    // Secondary category tagging
    if (searchable.includes('altın') || searchable.includes('gold')) matchedCategories.add('gold_commodity');
    if (searchable.includes('dolar') || searchable.includes('euro') || searchable.includes('fed')) matchedCategories.add('forex');
    if (searchable.includes('bitcoin') || searchable.includes('kripto') || searchable.includes('crypto')) matchedCategories.add('crypto');
    if (searchable.includes('borsa') || searchable.includes('hisse') || searchable.includes('nasdaq') || searchable.includes('bist')) matchedCategories.add('stock');
    if (searchable.includes('konut') || searchable.includes('emlak') || searchable.includes('gayrimenkul')) matchedCategories.add('real_estate');
    if (searchable.includes('otomobil') || searchable.includes('araç')) matchedCategories.add('vehicle');

    const sentiment = detectSentiment(`${item.title} ${item.description}`);
    const symbolList = Array.from(matchedSymbols);
    const catList = Array.from(matchedCategories);

    // Impact score: prioritize articles directly matching user's holdings & fresher articles
    const ageHours = Math.max(0, (Date.now() - Date.parse(item.pubDate)) / 3600000);
    const recencyBonus = ageHours < 12 ? 3 : ageHours < 24 ? 2 : 1;
    const impactScore = Math.min(10, 3 + symbolList.length * 2 + recencyBonus);

    articles.push({
      id: crypto.createHash('sha1').update(item.link + item.title).digest('hex').slice(0, 14),
      title: item.title,
      summary: item.description.length > 220 ? `${item.description.slice(0, 217)}...` : item.description,
      aiInsight: generatePerArticleAiInsight(item.title, sentiment, symbolList),
      source: item.source,
      url: item.link,
      publishedAt: item.pubDate,
      relatedSymbols: symbolList,
      relatedCategories: catList.length > 0 ? catList : ['stock'],
      sentiment,
      impactScore,
    });
  }

  // Sort by relevance to user's portfolio first, then recency
  articles.sort((a, b) => {
    if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });

  // Fallback curated articles only if completely offline
  if (articles.length === 0) {
    const now = new Date().toISOString();
    return [
      {
        id: 'offline-1',
        title: 'Küresel piyasalarda teknoloji hisseleri ve altın fiyatlarında dengeli seyir',
        summary: 'Merkez bankası faiz beklentileri, ABD teknoloji hisseleri ve güvenli liman altın fiyatlarını etkilemeye devam ediyor.',
        aiInsight: 'Portföyünüzdeki hisse ve altın dengesi volatiliteye karşı koruma sağlıyor.',
        source: 'Piyasa Özeti',
        url: 'https://news.google.com',
        publishedAt: now,
        relatedSymbols: assets.slice(0, 3).map((a) => a.symbol),
        relatedCategories: ['stock', 'gold_commodity'],
        sentiment: 'neutral',
        impactScore: 8,
      },
    ];
  }

  return articles.slice(0, 40);
}
