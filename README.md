# VarlıkPulse — iOS & Android Çoklu Varlık ve AI Portföy Takip Uygulaması

**VarlıkPulse**, hisse senedi (BIST & ABD/Global), kripto para, altın/emtia (Gram, Çeyrek, Cumhuriyet, Ons), döviz, gayrimenkul (ev/arsa), araç ve nakit/fon gibi **tüm finansal ve fiziksel varlıkların** tek bir mobil uygulamada yönetilmesini sağlayan çapraz platform (**iOS & Android**) bir finans uygulamasıdır.

---

## Seçilen Teknoloji Mimarisi

| Katman | Teknoloji | Neden Seçildi? |
|---|---|---|
| **Mobil Uygulama (iOS & Android)** | **React Native + Expo SDK 58 + TypeScript** | Tek kod tabanıyla hem iOS hem Android'de (ve Web önizlemede) yerel performans, Expo Go ile anında gerçek cihaz testi, kolay App Store & Play Store derlemesi. |
| **Navigasyon & UI** | **React Navigation Bottom Tabs + React Native SVG + Linear Gradient** | Akıcı alt menü (5 sekme), etkileşimli SVG performans & dağılım grafikleri, koyu özel bankacılık (Obsidian & Emerald) tasarımı. |
| **Backend API & Canlı Akım** | **Node.js + Express + TypeScript + WebSocket (`ws`)** | Asenkron batch fiyat çekimi, anlık WebSocket delta yayını, düşük gecikmeli REST uç noktaları. |
| **Veritabanı** | **SQLite (`node:sqlite` WAL modu)** | Sıfır ek kurulum gereksinimi, kalıcı portföy, alarm, hedef ve ayar depolaması. |
| **Canlı Piyasa Kaynakları** | **Binance Public Batch API, Yahoo Finance v8 API, Open ER-API** | API anahtarı gerektirmeden anlık kripto, ABD/BIST hisse, döviz ve canlı Ons × USD/TRY formülüyle Gram/Çeyrek Altın hesaplaması. |
| **AI Haber Özeti** | **Google News RSS + Gemini AI / Dahili Akıllı NLP Motoru** | Kullanıcının sahip olduğu varlıklara özel günlük global & yerel haber taraması ve yapay zeka destekli özet brifing. |

---

## Uygulanan Performans Mühendisliği Teknikleri

1. **Batch Fiyat Çekimi (Provider Bazlı Toplu İstek):** Tüm kripto varlıklar tek bir Binance batch HTTP isteğiyle, tüm döviz kurları tek çağrıyla, hisse senetleri ise sınırlı eşzamanlılık havuzuyla (max concurrency = 5) çekilir.
2. **Multi-Tier SWR (Stale-While-Revalidate) LRU Önbellek:** Kripto için 15 sn, hisse/döviz için 30 sn taze TTL + 5 dk stale penceresi. Önbellek süresi dolduğunda kullanıcıyı bekletmeden anında veri döner, arka planda yeniler.
3. **Single-Flight Request Coalescing:** Aynı anda gelen eşzamanlı istekler tek bir dış API çağrısında birleştirilerek rate-limit ve gereksiz trafik önlenir.
4. **WebSocket Delta Yayını & 500ms Micro-Batching:** Backend yalnızca fiyatı değişen sembolleri (delta) yayınlar; mobil istemci gelen tikleri 500 ms'lik pencerede birleştirerek React re-render fırtınasını engeller.
5. **Sunucu Taraflı Pagination + Sanallaştırılmış Liste (Virtualized Scroll):** `GET /api/assets` ve `GET /api/news` uç noktaları sayfalı (`page`, `limit`), filtrelenebilir ve sıralanabilir çalışır; mobilde `FlatList` (`windowSize`, `maxToRenderPerBatch`, `removeClippedSubviews`, `React.memo`, debounced arama) ile yüzlerce varlıkta dahi 60 FPS akıcılık sağlanır.

---

## Ekranlar (Alt Navbar — 5 Sekme)

1. **Özet (İlk Açılış Ekranı):**
   - Toplam Net Varlık kartı (`TRY / USD / EUR` anlık çevrim, gizlilik gözü, canlı WebSocket bağlantısı).
   - **AI Günlük Portföy Brifingi:** Kullanıcının elindeki varlıklara göre günün global haberlerinin yapay zeka özeti, piyasa duyarlılığı rozeti ve etkilenen semboller.
   - Canlı USD/EUR/Gram Altın/BTC şeridi ve günün en çok hareket eden varlıkları.
2. **Varlıklar:** Kategori filtreleri, debounced arama, sıralama, sayfalı + sanallaştırılmış canlı varlık listesi, yeni varlık ekleme (canlı sembol arama veya taşınmaz/araç manuel değerleme) ve detay/düzenleme ekranı.
3. **Performans:** **Günlük (1G), Haftalık (1H), Aylık (1A), Yıllık (1Y), Tümü** etkileşimli SVG getiri eğrisi (dokunarak tarih/getiri inceleme), Varlık Sınıfı Dağılımı (Donut grafik + Çeşitlendirme Skoru) ve varlık bazlı Kâr/Zarar analizi.
4. **Haberler:** "Varlıklarımla İlgili" ve "Tüm Global Piyasalar" ayrımı, kategori filtreleri, her haber için AI etki yorumu ve duyarlılık rozetleri.
5. **Araçlar:** Anlık Döviz & Altın Çevirici, Canlı Fiyat Alarmları (backend tarafından anlık tetiklenir), Finansal Hedef Takibi, opsiyonel Gemini API Key ayarı ve **Canlı Backend Performans Telemetrisi** (Cache isabet oranı, batch gecikmesi).

---

## Kurulum ve Çalıştırma

### 1. Backend'i Başlatın
```bash
cd backend
npm install
npm start
```
Backend `http://localhost:4000` ve WebSocket `ws://localhost:4000/ws/prices` adresinde çalışacaktır.

### 2. Mobil Uygulamayı Başlatın (iOS, Android ve Web)
Yeni bir terminal açın:
```bash
cd mobile
npm install --legacy-peer-deps
npx expo start
```
- **Gerçek iPhone / Android Cihazda:** Telefonunuza **Expo Go** uygulamasını yükleyip terminaldeki QR kodu okutun. Uygulama aynı Wi-Fi ağındaki backend IP'sini otomatik algılar.
- **Android Emülatör:** Terminalde `a` tuşuna basın (`10.0.2.2:4000` otomatik algılanır).
- **iOS Simülatör (macOS):** Terminalde `i` tuşuna basın.
- **Tarayıcı Önizleme:** Terminalde `w` tuşuna basın.

### 3. Opsiyonel: Google Gemini AI ile Haber Özetini Güçlendirme
Uygulama hiçbir API anahtarı olmadan dahili Akıllı NLP motoruyla gerçek zamanlı haber özetleri üretir. Dilerseniz Google Gemini API anahtarınızı `backend/.env` dosyasına (`GEMINI_API_KEY=...`) ekleyebilir veya doğrudan uygulamanın **Araçlar -> AI Haber Özetleyici Motoru** bölümünden kaydedebilirsiniz.
