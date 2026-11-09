import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Globe2,
  Headphones,
  MapPin,
  Map,
  List,
  Search,
  Volume2,
  X,
} from "lucide-react";
import {
  api,
  uiMessage,
  mediaUrl,
  SourceAttribution,
  SpeechPlayer,
  recordEngagement,
  recordVisit,
} from "@quan1/api-client";
import { getCategoryLabel } from "@quan1/contracts";
import type { PublicCategory, Language, Locale, Poi } from "@quan1/contracts";
import { AuthControls } from "./Auth";
import { MapExplorer } from "./MapExplorer";
import { MobileAppCard } from "./MobileAppCard";
import { expoGoUrl } from "./expo-link";
import { useVisitorNavigation } from "./navigation";
import { normalizeSearch } from "./search";
import { useSitePresence } from "./useSitePresence";
import { Tours } from "./Tours";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "./styles.css";

declare const __EXPO_QR_ENABLED__: string;
declare const __EXPO_GO_URL__: string;
const mobileAppUrl = expoGoUrl(__EXPO_QR_ENABLED__, __EXPO_GO_URL__);

function preference(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function savePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Preferences can remain in memory. */ }
}

function Visitor() {
  const [uiLocale, setUiLocale] = useState(() =>
    preference("visitor-ui-locale") === "en" ? "en" : "vi",
  );
  const [locale, setLocale] = useState<Locale>(
    () => preference("visitor-locale") || "vi",
  );
  const [languages, setLanguages] = useState<Language[]>([]);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [languageError, setLanguageError] = useState("");
  const [pois, setPois] = useState<Poi[]>([]);
  const [loading, setLoading] = useState(true);
  const [presenceReady, setPresenceReady] = useState(false);
  useSitePresence(presenceReady);
  const [error, setError] = useState("");
  const navigation = useVisitorNavigation(loading);
  const { query, view, setQuery, setView } = navigation;
  const selected = pois.find((poi) => poi.id === navigation.poi) ?? null;
  const [retry, setRetry] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const vi = uiLocale === "vi";
  const language = languages.find((item) => item.code === locale);
  useEffect(() => {
    let ignore = false;
    api<PublicCategory[]>("/categories")
      .then((items) => {
        if (!ignore) setCategories(items);
      })
      .catch(() => {});
    api<Language[]>("/languages")
      .then((items) => {
        if (ignore) return;
        setLanguages(items);
        setLocale((current) =>
          items.some((item) => item.code === current) ? current : "vi",
        );
        setLanguageError("");
      })
      .catch((error) => {
        if (!ignore) setLanguageError(error.message);
      });
    return () => {
      ignore = true;
    };
  }, [retry]);
  useEffect(() => {
    if (!language) return;
    savePreference("visitor-locale", locale);
  }, [locale, language?.code]);
  useEffect(() => {
    document.documentElement.lang = uiLocale;
    savePreference("visitor-ui-locale", uiLocale);
  }, [uiLocale]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    if (!language) return;
    let ignore = false;
    setLoading(true);
    setError("");
    api<{ items: Poi[] }>(`/pois?locale=${encodeURIComponent(locale)}`)
      .then((data) => {
        if (!ignore) {
          setPois(data.items);
          setPresenceReady(true);
          // The list response establishes the anonymous cookie before recording.
          recordVisit();
        }
      })
      .catch((e) => {
        if (!ignore) setError(e.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [locale, language?.code, retry]);
  const narration = selected?.translations[locale];
  useEffect(() => {
    if (selected) recordEngagement(selected.id, "view");
  }, [selected?.id]);
  const search = normalizeSearch(query);
  const list = pois.filter((p) =>
    normalizeSearch(`${p.name} ${p.address} ${p.translations[locale]?.title ?? ""}`)
      .includes(search),
  );
  function back() {
    navigation.back();
  }
  function openDetail(poi: Poi) {
    navigation.open(poi.id);
  }
  return (
    <>
      <header>
        <a href="/" className="logo">
          <Headphones size={25} />
          <span>
            saigon<strong>stories.</strong>
          </span>
        </a>
        <div className="header-actions">
          <button
            className="button secondary"
            aria-label={vi ? "Ngôn ngữ giao diện" : "Interface language"}
            onClick={() => setUiLocale(vi ? "en" : "vi")}
          >
            {vi ? "Tiếng Việt / English" : "English / Tiếng Việt"}
          </button>
          <label className="language">
            <Globe2 size={16} />
            <span>{vi ? "Ngôn ngữ thuyết minh" : "Narration language"}</span>
            <select
              aria-label={vi ? "Ngôn ngữ thuyết minh" : "Narration language"}
              value={locale}
              disabled={!languages.length}
              onChange={(event) => setLocale(event.target.value)}
            >
              {languages.length ? (
                languages.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.native_name}
                  </option>
                ))
              ) : (
                <option value={locale}>{locale}</option>
              )}
            </select>
          </label>
          <AuthControls
            locale={uiLocale}
            onLocaleChange={() => setUiLocale(vi ? "en" : "vi")}
          />
        </div>
      </header>
      <main>
        <nav className="visitor-sections" aria-label={vi ? "Khám phá" : "Explore"}>
          <button className="button secondary" aria-current={navigation.section === "places" ? "page" : undefined}
            onClick={() => { if (navigation.section !== "places") navigation.showPlaces(); }}>
            {vi ? "Địa điểm" : "Places"}
          </button>
          <button className="button secondary" aria-current={navigation.section === "tours" ? "page" : undefined}
            onClick={() => { if (navigation.section !== "tours") navigation.showTours(); }}>
            {vi ? "Tuyến tham quan" : "Tours"}
          </button>
        </nav>
        {!online && (
          <p className="notice">
            {vi
              ? "Bạn đang ngoại tuyến. Phiên bản này cần kết nối mạng để tải nội dung."
              : "You are offline. This version needs a connection to load content."}
          </p>
        )}
        {navigation.section === "tours" ? (
          <Tours key={navigation.tour || "tour-list"} tourId={navigation.tour} locale={locale}
            uiLocale={uiLocale} languages={languages} onOpen={navigation.openTour} onBack={navigation.backTour}
            onReady={navigation.onToursReady} />
        ) : languageError ? (
          <div className="empty">
            <p role="alert">{uiMessage(languageError, vi ? "vi" : "en")}</p>
            <button className="button" onClick={() => setRetry((n) => n + 1)}>
              {vi ? "Thử lại" : "Try again"}
            </button>
          </div>
        ) : loading ? (
          <div className="empty">
            {vi ? "Đang tìm những câu chuyện…" : "Finding stories…"}
          </div>
        ) : error ? (
          <div className="empty">
            <h2>
              {vi ? "Chưa tải được nội dung" : "Could not load this story"}
            </h2>
            <p role="alert">{uiMessage(error, vi ? "vi" : "en")}</p>
            <button className="button" onClick={() => setRetry((n) => n + 1)}>
              {vi ? "Thử lại" : "Try again"}
            </button>
          </div>
        ) : navigation.poi && !selected ? (
          <div className="empty">
            <h2>{vi ? "Địa điểm không còn công khai" : "This place is unavailable"}</h2>
            <p>{vi ? "Liên kết có thể đã cũ. Hãy xem các địa điểm hiện có." : "This link may be out of date. Browse available places."}</p>
            <button className="button" onClick={back}>{vi ? "Tất cả địa điểm" : "All places"}</button>
          </div>
        ) : selected ? (
          <article className="story">
            <button className="back" onClick={back}>
              <ArrowLeft size={16} />
              {vi ? "Tất cả địa điểm" : "All places"}
            </button>
            <div className="story-cover">
              {selected.image_id || selected.source?.image_url ? (
                <img
                  src={
                    selected.image_id
                      ? mediaUrl(selected.image_id)
                      : (selected.source?.image_url ?? "")
                  }
                  alt={narration?.title || selected.name}
                />
              ) : (
                <div className="illustration">
                  <MapPin size={54} />
                </div>
              )}
            </div>
            <span className="eyebrow">
              {vi ? "QUẬN 1" : "DISTRICT 1"} · SAIGON STORIES
            </span>
            <h1 lang={locale} dir={language?.direction}>
              {narration?.title || selected.name}
            </h1>
            <p className="address">
              <MapPin size={15} />
              {selected.address}
            </p>
            <p>
              {getCategoryLabel(
                categories.find(
                  (category) => category.id === selected.category_id,
                ),
                uiLocale,
              )}
            </p>
            {selected.is_demo && (
              <p className="notice">
                {vi
                  ? "Nội dung mẫu, không thay thế thông tin du lịch đã được xác minh."
                  : "Sample content. Verify travel information independently."}
              </p>
            )}
            <section
              className="player"
              aria-label={vi ? "Trình phát thuyết minh" : "Narration player"}
            >
              <div>
                <Volume2 size={21} />
                <strong>
                  {vi ? "Lắng nghe câu chuyện" : "Listen to the story"}
                </strong>
                <span>{language?.native_name}</span>
              </div>
              {narration?.text && language ? (
                <SpeechPlayer
                  key={`${selected.id}-${locale}`}
                  text={narration.text}
                  speechLocale={language.speech_locale}
                  uiLocale={vi ? "vi" : "en"}
                  onStarted={() => recordEngagement(selected.id, "listen")}
                />
              ) : (
                <p className="notice">
                  {vi
                    ? "Chưa có bài thuyết minh cho ngôn ngữ này. Hãy chọn ngôn ngữ khác."
                    : "No narration in this language. Please choose another language."}
                </p>
              )}
            </section>
            <h2 className="story-heading">
              {vi ? "Câu chuyện của địa điểm" : "The story of this place"}
            </h2>
            <p className="narration" lang={locale} dir={language?.direction}>
              {narration?.text}
            </p>
            <SourceAttribution
              source={selected.source}
              vi={vi}
              imageUsed={!selected.image_id}
            />
          </article>
        ) : (
          <>
            <div className={`hero${mobileAppUrl ? " hero-with-mobile" : ""}`}>
              <div className="hero-copy">
                <span className="eyebrow">HELLO, SAIGON EXPLORER</span>
                <h1>
                  {vi ? (
                    <>
                      Sài Gòn, qua
                      <br />
                      <em>những câu chuyện.</em>
                    </>
                  ) : (
                    <>
                      Saigon, told
                      <br />
                      <em>one story at a time.</em>
                    </>
                  )}
                </h1>
                <p>
                  {vi
                    ? "Chậm lại một chút. Lắng nghe và khám phá vẻ đẹp Quận 1 theo cách của riêng bạn."
                    : "Slow down. Listen to the stories and discover District 1 at your own pace."}
                </p>
                <div className="hero-actions">
                  <button className="button" onClick={() => {
                    setView("map");
                    document.getElementById("places")?.scrollIntoView();
                  }}>{vi ? "Khám phá bản đồ" : "Explore the map"}</button>
                  <a className="button secondary" href="#places" onClick={() => setView("list")}>{vi ? "Xem địa điểm" : "View places"}</a>
                </div>
              </div>
              {mobileAppUrl && <MobileAppCard url={mobileAppUrl} vi={vi} />}
            </div>
            <div className="list-heading" id="places">
              <h2>{vi ? "Địa điểm để lắng nghe" : "Places with a story"}</h2>
              <label className="search">
                <Search size={17} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={vi ? "Tìm địa điểm" : "Search places"}
                  placeholder={vi ? "Bạn muốn khám phá đâu?" : "Where to next?"}
                />
                {query && <button type="button" aria-label={vi ? "Xóa tìm kiếm" : "Clear search"} onClick={() => setQuery("")}><X size={17} /></button>}
              </label>
            </div>
            <div
              className="map-view-toggle"
              aria-label={vi ? "Chế độ xem địa điểm" : "Places view"}
            >
              <button
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                <List size={17} />
                {vi ? "Danh sách" : "List"}
              </button>
              <button
                aria-pressed={view === "map"}
                onClick={() => setView("map")}
              >
                <Map size={17} />
                {vi ? "Bản đồ" : "Map"}
              </button>
            </div>
            {list.length === 0 && view === "list" ? (
              <div className="empty">
                <Headphones size={37} />
                <h2>
                  {search && pois.length ? (vi ? "Không có kết quả tìm kiếm" : "No matching places") : vi
                    ? "Những câu chuyện đang được chuẩn bị"
                    : "Stories are on their way"}
                </h2>
                <p>
                  {search && pois.length
                    ? vi
                      ? "Thử một từ khóa khác."
                      : "Try a different keyword."
                    : vi
                      ? "Các địa điểm sẽ xuất hiện sau khi được kiểm tra và xuất bản. Hẹn gặp bạn sớm!"
                      : "Places will appear here once reviewed and published. See you soon!"}
                </p>
                {search && pois.length > 0 && <button className="button" onClick={() => setQuery("")}>{vi ? "Xóa tìm kiếm" : "Clear search"}</button>}
              </div>
            ) : view === "map" ? (
              <MapExplorer
                places={list}
                gpsPlaces={pois}
                languages={languages}
                locale={locale}
                uiLocale={uiLocale}
                categories={categories}
                onDetail={openDetail}
                viewport={navigation.mapViewport.current}
                onViewportChange={navigation.rememberMap}
              />
            ) : (
              <div className="place-list">
                {list.map((p) => (
                  <button
                    className="place"
                    key={p.id}
                    onClick={() => openDetail(p)}
                  >
                    <div className="place-image">
                      {p.image_id || p.source?.image_url ? (
                        <img
                          src={
                            p.image_id
                              ? mediaUrl(p.image_id)
                              : (p.source?.image_url ?? "")
                          }
                          alt=""
                        />
                      ) : (
                        <MapPin size={36} />
                      )}
                    </div>
                    <div>
                      <small>{vi ? "QUẬN 1" : "DISTRICT 1"}</small>
                      <h3 lang={locale} dir={language?.direction}>
                        {p.translations[locale]?.title || p.name}
                      </h3>
                      <p>{p.address}</p>
                      {(p.latitude === null || p.longitude === null) && <p>{vi ? "Chưa có tọa độ trên bản đồ" : "Map location is not available yet"}</p>}
                      <p>
                        {getCategoryLabel(
                          categories.find(
                            (category) => category.id === p.category_id,
                          ),
                          uiLocale,
                        )}
                      </p>
                      <p className="place-description">
                        {p.short_description ||
                          p.translations[locale]?.text.slice(0, 150)}
                      </p>
                      <span>
                        <Headphones size={14} />
                        {vi ? "Lắng nghe câu chuyện" : "Listen to the story"}
                        <ArrowRight size={15} />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      <footer>
        Saigon Stories ·{" "}
        {vi ? "Lắng nghe. Khám phá. Kết nối." : "Listen. Explore. Connect."}
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Visitor />
  </StrictMode>,
);
