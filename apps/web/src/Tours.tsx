import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clock3, MapPin, Route } from "lucide-react";
import { api, ApiError, mediaUrl, recordEngagement, SourceAttribution, SpeechPlayer, uiMessage } from "@quan1/api-client";
import {
  completeTourStop, createTourProgress, parseTourProgress, selectTourStop, tourProgressKey,
  type Language, type PublicTour, type TourProgress, type TourSummary,
} from "@quan1/contracts";
import "./tours.css";

export function Tours({ tourId, locale, uiLocale, languages, onOpen, onBack, onReady }: {
  tourId: string; locale: string; uiLocale: string; languages: Language[];
  onOpen: (id: string) => void; onBack: () => void;
  onReady: () => void;
}) {
  const vi = uiLocale === "vi";
  const [items, setItems] = useState<TourSummary[]>([]);
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [progress, setProgress] = useState<TourProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [changedRelease, setChangedRelease] = useState(false);
  const [retry, setRetry] = useState(0);
  const focus = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setUnavailable(false); setTour(null); setProgress(null);
    const load = async () => {
      try {
        if (tourId) {
          const data = await api<PublicTour>(`/tours/${encodeURIComponent(tourId)}`, { signal: controller.signal });
          if (controller.signal.aborted) return;
          setTour(data);
          try {
            const stored = localStorage.getItem(tourProgressKey(data.id));
            const restored = parseTourProgress(stored, data);
            setProgress(restored); setChangedRelease(Boolean(stored && !restored)); setStorageError(false);
          } catch { setStorageError(true); }
        } else {
          const data = await api<{ items: TourSummary[] }>("/tours", { signal: controller.signal });
          if (!controller.signal.aborted) setItems(data.items);
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        setUnavailable(e instanceof ApiError && e.status === 404);
        setError(e instanceof Error ? e.message : "Request failed");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load();
    return () => controller.abort();
  }, [tourId, retry]);
  useEffect(() => { if (!loading) onReady(); }, [loading, onReady]);

  function save(next: TourProgress) {
    setProgress(next);
    try {
      localStorage.setItem(tourProgressKey(next.tour_id), JSON.stringify(next));
      setStorageError(false);
    } catch { setStorageError(true); }
  }
  function choose(index: number) {
    if (!tour || !progress) return;
    save(selectTourStop(tour, progress, index));
    requestAnimationFrame(() => focus.current?.focus());
  }
  const stop = tour && progress ? tour.stops[progress.current_index] : null;
  useEffect(() => {
    if (stop && progress?.status === "in_progress") recordEngagement(stop.poi.id, "view");
  }, [stop?.poi.id, tour?.release_id, progress?.status]);

  if (loading) return <div className="empty" role="status">{vi ? "Đang tải tuyến tham quan…" : "Loading tours…"}</div>;
  if (error) return <section className="empty">
    <h1>{unavailable ? (vi ? "Tuyến tham quan không còn công khai" : "This tour is unavailable") : (vi ? "Chưa tải được tuyến tham quan" : "Could not load tours")}</h1>
    <p role="alert">{unavailable ? (vi ? "Một điểm dừng hoặc tuyến đã được ẩn. Hãy chọn tuyến hiện có." : "The tour or one of its stops has been withdrawn. Choose an available tour.") : uiMessage(error, vi ? "vi" : "en")}</p>
    <button className="button" onClick={() => setRetry(n => n + 1)}>{vi ? "Thử lại" : "Try again"}</button>
    {tourId && <button className="button secondary" onClick={onBack}>{vi ? "Tất cả tuyến" : "All tours"}</button>}
  </section>;
  if (!tourId) return <section className="tours" aria-labelledby="tours-title">
    <span className="eyebrow">SAIGON STORIES</span>
    <h1 id="tours-title">{vi ? "Khám phá theo hành trình" : "Explore a curated route"}</h1>
    <p>{vi ? "Chọn tuyến đã được kiểm tra, đi qua từng điểm và tiếp tục khi bạn sẵn sàng." : "Choose a reviewed tour, explore each stop and continue at your own pace."}</p>
    {!items.length ? <div className="empty"><Route size={36}/><h2>{vi ? "Các tuyến đang được chuẩn bị" : "Tours are on their way"}</h2><p>{vi ? "Tuyến sẽ xuất hiện sau khi được kiểm tra và công bố." : "Tours appear here after review and publication."}</p></div> :
      <div className="tour-grid">{items.map(item => <article className="tour-card" key={item.id}>
        <Route size={26} aria-hidden="true"/><h2>{item.name}</h2><p>{item.description}</p>
        <p className="tour-meta"><Clock3 size={16} aria-hidden="true"/>{item.duration_minutes} {vi ? "phút dự kiến" : "estimated min"} · {item.stop_count} {vi ? "điểm dừng" : "stops"}</p>
        <button className="button" onClick={() => onOpen(item.id)}>{vi ? "Xem tuyến" : "View tour"}</button>
      </article>)}</div>}
  </section>;
  if (!tour) return null;
  const language = languages.find(item => item.code === locale);
  const narration = stop?.poi.translations[locale];
  const completed = progress?.status === "completed";
  return <section className="tours" aria-labelledby="tour-title">
    <button className="back" onClick={onBack}><ArrowLeft size={16}/>{vi ? "Tất cả tuyến" : "All tours"}</button>
    <span className="eyebrow">{vi ? "TUYẾN THAM QUAN" : "WALKING TOUR"}</span>
    <h1 id="tour-title">{tour.name}</h1><p>{tour.description}</p>
    <p className="tour-meta"><Clock3 size={16}/>{tour.duration_minutes} {vi ? "phút dự kiến" : "estimated min"} · {tour.stop_count} {vi ? "điểm dừng" : "stops"}</p>
    <p className="tour-device-note">{vi ? "Tiến độ được lưu trên trình duyệt này, không cần đăng nhập. Cần mạng để tải nội dung." : "Progress is saved in this browser, without signing in. Loading content requires a connection."}</p>
    {storageError && <p className="notice" role="alert">{vi ? "Trình duyệt chưa lưu được tiến độ. Bạn vẫn có thể tiếp tục trong phiên này." : "Progress could not be saved. You can continue in this session."}</p>}
    {changedRelease && !progress && <p className="notice" role="status">{vi ? "Tiến độ cũ không khớp phiên bản tuyến hiện tại. Hãy bắt đầu lại với tuyến này." : "Saved progress does not match this tour version. Start this version again."}</p>}
    {!progress ? <>
      <ol className="tour-preview">{tour.stops.map(item => <li key={item.poi.id}><strong>{item.poi.name}</strong><span>{item.poi.address}</span></li>)}</ol>
      <button className="button" onClick={() => {
        save(createTourProgress(tour)); requestAnimationFrame(() => focus.current?.focus());
      }}>{vi ? "Bắt đầu tham quan" : "Start tour"}</button>
    </> : completed ? <div className="tour-finished" role="status">
      <Check size={36} aria-hidden="true"/><h2 ref={focus} tabIndex={-1}>{vi ? "Bạn đã hoàn thành tuyến tham quan!" : "You have completed this tour!"}</h2>
      <p>{vi ? "Cảm ơn bạn đã khám phá những câu chuyện Sài Gòn." : "Thank you for exploring Saigon's stories."}</p>
      <button className="button" onClick={() => {
        save(createTourProgress(tour)); requestAnimationFrame(() => focus.current?.focus());
      }}>{vi ? "Tham quan lại" : "Restart tour"}</button>
    </div> : stop && <div className="tour-journey">
      <nav className="tour-stop-nav" aria-label={vi ? "Điểm dừng trong tuyến" : "Tour stops"}>
        <p role="status">{progress.completed_stop_ids.length}/{tour.stop_count} {vi ? "điểm đã hoàn thành" : "stops completed"}</p>
        <ol>{tour.stops.map((item, index) => <li key={item.poi.id}>
          <button aria-current={index === progress.current_index ? "step" : undefined} onClick={() => choose(index)}>
            <span>{index + 1}. {item.poi.name}</span>{progress.completed_stop_ids.includes(item.poi.id) && <Check size={17} aria-label={vi ? "Đã hoàn thành" : "Completed"}/>}
          </button>
        </li>)}</ol>
      </nav>
      <article className="tour-stop" key={`${tour.release_id}-${stop.poi.id}`}>
        <span className="eyebrow">{vi ? "ĐIỂM DỪNG" : "STOP"} {progress.current_index + 1}/{tour.stop_count}</span>
        <h2 ref={focus} tabIndex={-1} lang={locale} dir={language?.direction}>{narration?.title || stop.poi.name}</h2>
        <p className="address"><MapPin size={15}/>{stop.poi.address}</p>
        {(stop.poi.image_id || stop.poi.source?.image_url) && <img className="tour-stop-image" src={stop.poi.image_id ? mediaUrl(stop.poi.image_id) : stop.poi.source?.image_url ?? ""} alt=""/>}
        {stop.poi.is_demo && <p className="notice">{vi ? "Nội dung mẫu, cần kiểm tra thông tin trước khi tham quan." : "Sample content. Verify travel information before visiting."}</p>}
        {narration?.text && language ? <>
          <SpeechPlayer key={`${stop.poi.id}-${locale}`} text={narration.text} speechLocale={language.speech_locale} uiLocale={vi ? "vi" : "en"} onStarted={() => recordEngagement(stop.poi.id, "listen")}/>
          <p className="narration" lang={locale} dir={language.direction}>{narration.text}</p>
        </> : <p className="notice">{vi ? "Điểm này chưa có thuyết minh cho ngôn ngữ đã chọn. Hãy chọn ngôn ngữ khác." : "Narration is unavailable in this language. Choose another narration language."}</p>}
        <SourceAttribution source={stop.poi.source} vi={vi} imageUsed={!stop.poi.image_id}/>
        {stop.poi.latitude !== null && stop.poi.longitude !== null && <a className="button secondary" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${stop.poi.latitude},${stop.poi.longitude}&travelmode=walking`}>{vi ? "Mở chỉ đường đi bộ" : "Open walking directions"}</a>}
        <button className="button" onClick={() => {
          save(completeTourStop(tour, progress));
          requestAnimationFrame(() => focus.current?.focus());
        }}>{progress.completed_stop_ids.includes(stop.poi.id) ? (vi ? "Đến điểm chưa hoàn thành" : "Next unfinished stop") : (vi ? "Hoàn thành điểm này" : "Complete this stop")}</button>
      </article>
    </div>}
  </section>;
}
