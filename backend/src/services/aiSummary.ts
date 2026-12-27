import crypto from 'crypto';
import { config } from '../config.js';
import { dbRepo } from '../db/database.js';
import { AIBriefing, EnrichedAsset, NewsArticle } from '../types/index.js';
import { SwrCache } from './cache.js';

const briefingCache = new SwrCache<AIBriefing>(20);

function getActiveGeminiKey(): string {
  return dbRepo.getSetting('geminiApiKey') || config.geminiApiKey || '';
}

/**
 * Generates an AI Daily Portfolio News Briefing tailored to the user's current holdings.
 * Uses Google Gemini API if configured; otherwise runs our structured NLP synthesis engine
 * directly over today's live fetched news and real-time portfolio moves.
 */
export async function generateDailyAIBriefing(
  holdings: EnrichedAsset[],
  articles: NewsArticle[],
  forceRefresh = false
): Promise<AIBriefing> {
  const sig = `${holdings.map((h) => h.symbol).sort().join(',')}:${articles.slice(0, 8).map((a) => a.id).join(',')}:${getActiveGeminiKey() ? 'gem' : 'nlp'}`;
  const cacheKey = `BRIEF:${crypto.createHash('md5').update(sig).digest('hex')}`;

  if (!forceRefresh) {
    const cached = briefingCache.get(cacheKey);
    if (cached?.isFresh) return cached.value;
  }

  const apiKey = getActiveGeminiKey();
  let briefing: AIBriefing | null = null;

  if (apiKey && articles.length > 0) {
    briefing = await synthesizeWithGemini(apiKey, holdings, articles);
  }

  if (!briefing) {
    briefing = synthesizeWithSmartNLP(holdings, articles);
  }

  briefingCache.set(cacheKey, briefing, config.newsCacheTtlMs, config.staleCacheTtlMs * 2);
  return briefing;
}

async function synthesizeWithGemini(
  apiKey: string,
  holdings: EnrichedAsset[],
  articles: NewsArticle[]
): Promise<AIBriefing | null> {
  try {
    const topHoldings = holdings
      .slice(0, 12)
      .map(
        (h) =>
          `${h.symbol} (${h.name}, Kategori: ${h.category}, Günlük: ${h.priceChangePercent24h.toFixed(2)}%, Ağırlık: %${h.weightPercent.toFixed(1)})`
      )
      .join('\n');

    const topNews = articles
      .slice(0, 12)
      .map((a, idx) => `${idx + 1}. [${a.source}] ${a.title} (İlgili: ${a.relatedSymbols.join(', ') || 'Genel'})`)
      .join('\n');

    const prompt = `Sen kıdemli bir özel bankacılık ve portföy stratejisti yapay zekasısın.
Kullanıcının elindeki varlıklar:
${topHoldings}

Bugünün canlı küresel ve yerel finans haberleri:
${topNews}

Görev: Kullanıcının mobil uygulamayı ilk açtığında 15 saniyede okuyabileceği, sade, profesyonel ve tamamen Türkçe bir "AI Günlük Portföy Brifingi" oluştur.
Sadece geçerli JSON döndür (markdown bloğu olmadan), şu şemaya tam uy:
{
  "headline": "Kısa ve çarpıcı 1 cümlelik günün özeti başlığı (max 85 karakter)",
  "marketMood": "bullish" | "bearish" | "mixed" | "calm",
  "moodLabel": "Pozitif Momentum" | "Temkinli Seyir" | "Karışık Sinyaller" | "Dengeli Piyasa",
  "executiveSummary": "2-3 cümlelik, kullanıcının sahip olduğu varlıkları doğrudan bağlayan günün global haber özeti.",
  "keyTakeaways": [
    {
      "title": "Kısa başlık (3-6 kelime)",
      "detail": "1-2 cümlelik aksiyon odaklı analiz",
      "sentiment": "positive" | "negative" | "neutral",
      "affectedSymbols": ["BTC", "XAU_GRAM"]
    }
  ]
}
keyTakeaways dizisinde 3 ila 4 madde olsun.`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) return null;

      const parsed = JSON.parse(rawText) as {
        headline: string;
        marketMood: AIBriefing['marketMood'];
        moodLabel: string;
        executiveSummary: string;
        keyTakeaways: AIBriefing['keyTakeaways'];
      };

      return {
        generatedAt: new Date().toISOString(),
        engine: 'gemini',
        headline: parsed.headline,
        marketMood: parsed.marketMood || 'mixed',
        moodLabel: parsed.moodLabel || 'Dengeli Piyasa',
        executiveSummary: parsed.executiveSummary,
        keyTakeaways: (parsed.keyTakeaways || []).slice(0, 4),
        watchedHoldingsCount: holdings.length,
        articlesAnalyzed: articles.length,
        topArticles: articles.slice(0, 4),
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function synthesizeWithSmartNLP(holdings: EnrichedAsset[], articles: NewsArticle[]): AIBriefing {
  const posCount = articles.filter((a) => a.sentiment === 'positive').length;
  const negCount = articles.filter((a) => a.sentiment === 'negative').length;

  // Analyze live price performance across holdings
  const liveMovers = holdings
    .filter((h) => h.priceSource !== 'manual')
    .sort((a, b) => Math.abs(b.priceChangePercent24h) - Math.abs(a.priceChangePercent24h));

  const topGainer = [...liveMovers].sort((a, b) => b.priceChangePercent24h - a.priceChangePercent24h)[0];
  const topLoser = [...liveMovers].sort((a, b) => a.priceChangePercent24h - b.priceChangePercent24h)[0];

  let marketMood: AIBriefing['marketMood'] = 'calm';
  let moodLabel = 'Dengeli Piyasa';
  if (posCount > negCount + 2) {
    marketMood = 'bullish';
    moodLabel = 'Pozitif Momentum';
  } else if (negCount > posCount + 2) {
    marketMood = 'bearish';
    moodLabel = 'Temkinli Seyir';
  } else if (posCount > 0 && negCount > 0) {
    marketMood = 'mixed';
    moodLabel = 'Seçici & Karışık';
  }

  // Group relevant live news by asset class
  const cryptoNews = articles.filter((a) => a.relatedCategories.includes('crypto'));
  const stockNews = articles.filter((a) => a.relatedCategories.includes('stock'));
  const goldFxNews = articles.filter(
    (a) => a.relatedCategories.includes('gold_commodity') || a.relatedCategories.includes('forex')
  );
  const realAssetNews = articles.filter(
    (a) => a.relatedCategories.includes('real_estate') || a.relatedCategories.includes('vehicle')
  );

  const takeaways: AIBriefing['keyTakeaways'] = [];

  if (stockNews.length > 0 && holdings.some((h) => h.category === 'stock')) {
    const lead = stockNews[0];
    const stockSyms = holdings
      .filter((h) => h.category === 'stock')
      .map((h) => h.symbol)
      .slice(0, 3);
    takeaways.push({
      title: 'Hisse & Borsa Gündemi',
      detail: `${lead.source} kaynaklı gelişme öne çıkıyor: "${lead.title}". Portföyünüzdeki hisse pozisyonları için gün içi hacim izlenmeli.`,
      sentiment: lead.sentiment,
      affectedSymbols: lead.relatedSymbols.length > 0 ? lead.relatedSymbols.slice(0, 3) : stockSyms,
    });
  }

  if (cryptoNews.length > 0 && holdings.some((h) => h.category === 'crypto')) {
    const lead = cryptoNews[0];
    const cryptoSyms = holdings
      .filter((h) => h.category === 'crypto')
      .map((h) => h.symbol)
      .slice(0, 3);
    takeaways.push({
      title: 'Kripto Varlık Akışı',
      detail: `Küresel kripto başlıklarında "${lead.title}" dikkat çekiyor. Kripto ağırlığınız günlük volatiliteye karşı aktif takip ediliyor.`,
      sentiment: lead.sentiment,
      affectedSymbols: lead.relatedSymbols.length > 0 ? lead.relatedSymbols.slice(0, 3) : cryptoSyms,
    });
  }

  if (goldFxNews.length > 0 && holdings.some((h) => h.category === 'gold_commodity' || h.category === 'forex')) {
    const lead = goldFxNews[0];
    const syms = holdings
      .filter((h) => h.category === 'gold_commodity' || h.category === 'forex')
      .map((h) => h.symbol)
      .slice(0, 3);
    takeaways.push({
      title: 'Altın, Döviz & Makro Denge',
      detail: `"${lead.title}" başlığı güvenli liman ve kur beklentilerini şekillendiriyor. Altın ve döviz rezervleriniz portföy dengesini destekliyor.`,
      sentiment: lead.sentiment,
      affectedSymbols: lead.relatedSymbols.length > 0 ? lead.relatedSymbols.slice(0, 3) : syms,
    });
  }

  if (realAssetNews.length > 0 && holdings.some((h) => h.category === 'real_estate' || h.category === 'vehicle')) {
    const lead = realAssetNews[0];
    const syms = holdings
      .filter((h) => h.category === 'real_estate' || h.category === 'vehicle')
      .map((h) => h.symbol)
      .slice(0, 2);
    takeaways.push({
      title: 'Taşınmaz & Fiziksel Varlık Piyasası',
      detail: `"${lead.title}" gelişmesi reel varlık değerlemeleri açısından önem taşıyor. Gayrimenkul ve araç değerlemelerinizi dönemsel güncelleyebilirsiniz.`,
      sentiment: lead.sentiment,
      affectedSymbols: syms,
    });
  }

  if (takeaways.length === 0 && articles.length > 0) {
    takeaways.push({
      title: 'Küresel Piyasa Özeti',
      detail: articles[0].title,
      sentiment: articles[0].sentiment,
      affectedSymbols: articles[0].relatedSymbols.slice(0, 3),
    });
  }

  const moverSummary =
    topGainer && topLoser && topGainer.id !== topLoser.id
      ? `Canlı piyasalarda ${topGainer.symbol} (${topGainer.priceChangePercent24h >= 0 ? '+' : ''}%${topGainer.priceChangePercent24h.toFixed(2)}) öne çıkarken, ${topLoser.symbol} (${topLoser.priceChangePercent24h >= 0 ? '+' : ''}%${topLoser.priceChangePercent24h.toFixed(2)}) daha baskılı seyrediyor.`
      : 'Portföyünüzdeki tüm varlıkların anlık piyasa verileri canlı olarak takip ediliyor.';

  const headline =
    marketMood === 'bullish'
      ? 'Küresel haber akışı portföy varlıklarınızı pozitif destekliyor'
      : marketMood === 'bearish'
      ? 'Küresel piyasalarda temkinli görünüm: çeşitlendirilmiş portföyünüz dengede'
      : 'Bugünün küresel gündemi: hisse, kripto ve güvenli limanlarda seçici hareket';

  const executiveSummary = `Bugün portföyünüzdeki ${holdings.length} varlıkla ilişkili ${articles.length} güncel global ve yerel haber tarandı. ${moverSummary} Çoklu varlık dağılımınız tekil piyasa şoklarına karşı koruma sağlıyor.`;

  return {
    generatedAt: new Date().toISOString(),
    engine: 'smart_nlp',
    headline,
    marketMood,
    moodLabel,
    executiveSummary,
    keyTakeaways: takeaways.slice(0, 4),
    watchedHoldingsCount: holdings.length,
    articlesAnalyzed: articles.length,
    topArticles: articles.slice(0, 4),
  };
}
