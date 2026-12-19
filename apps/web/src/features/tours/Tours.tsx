import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clock3, Download, MapPin, RefreshCw, Route, Trash2 } from "lucide-react";
import { api, ApiError, mediaUrl, recordEngagement, SourceAttribution, SpeechPlayer, uiMessage } from "@quan1/api-client";
import {
  completeTourStop, createTourProgress, formatBytes, journeyEvents, offlineTourStatus, offlineTourSummary,
  parseTourProgress, playbackErrorEvent, selectTourStop, tourProgressKey,
  type Language, type OfflineTourPackage, type PublicTour, type TourProgress, type TourSummary,
} from "@quan1/contracts";
import { journeys, newRunId } from "./journeys";
import {
  OfflineLimitError, listOfflineTours, offlineSupported, readOfflineTour, removeOfflineTour, saveOfflineTour,
} from "./offline";
import "./tours.css";

const unreachable = (error: unknown) => error instanceof ApiError && error.status === 0;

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
  // Saved packages; `offline` means the screen shows a saved copy, not the server.
  const [saved, setSaved] = useState<OfflineTourPackage[]>([]);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState("");
  const focus = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setUnavailable(false); setTour(null); setProgress(null);
    setOffline(false); setOfflineMessage("");
    const restore = (data: PublicTour) => {
      try {
        const stored = localStorage.getItem(tourProgressKey(data.id));
        const restored = parseTourProgress(stored, data);
        setProgress(restored); setChangedRelease(Boolean(stored && !restored)); setStorageError(false);
      } catch { setStorageError(true); }
    };
    const load = async () => {
      const downloads = await listOfflineTours().catch(() => []);
      if (controller.signal.aborted) return;
      setSaved(downloads);
      try {
        if (tourId) {
          try {
            const data = await api<PublicTour>(`/tours/${encodeURIComponent(tourId)}`, { signal: controller.signal });
            if (controller.signal.aborted) return;
            setTour(data); restore(data);
          } catch (e) {
            const copy = downloads.find(item => item.tour.id === tourId);
            // Withdrawn content must not stay readable from a download.
            if (e instanceof ApiError && e.status === 404 && copy) {
              await removeOfflineTour(tourId).catch(() => {});
              setSaved(current => current.filter(item => item.tour.id !== tourId));
            }
            if (!unreachable(e) || !copy || controller.signal.aborted) throw e;
            setTour(copy.tour); setOffline(true); restore(copy.tour);
          }
        } else {
          try {
            const data = await api<{ items: TourSummary[] }>("/tours", { signal: controller.signal });
            if (!controller.signal.aborted) setItems(data.items);
          } catch (e) {
            if (!unreachable(e) || !downloads.length) throw e;
            setItems(downloads.map(offlineTourSummary)); setOffline(true);
          }
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        setUnavailable(e instanceof ApiError && e.status === 404);
        setError(e instanceof Error ? e.message : "Request failed");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void load();
    void journeys.flush();
    return () => controller.abort();
  }, [tourId, retry]);
  useEffect(() => { if (!loading) onReady(); }, [loading, onReady]);

  function save(next: TourProgress) {
    void journeys.add(journeyEvents(progress, next));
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
  function begin() {
    if (!tour) return;
    save(createTourProgress(tour, Date.now(), newRunId()));
    requestAnimationFrame(() => focus.current?.focus());
  }
  const copy = tour ? saved.find(item => item.tour.id === tour.id) ?? null : null;
  async function download() {
    if (!tour || busy) return;
    setBusy(true); setOfflineMessage("");
    try {
      const result = await saveOfflineTour(tour, languages.length ? languages : copy?.languages ?? []);
      setSaved(current => [result, ...current.filter(item => item.tour.id !== result.tour.id)]);
      setOfflineMessage(result.missing_images
        ? (vi ? `Đã tải tuyến; ${result.missing_images} ảnh chưa tải được.` : `Tour saved; ${result.missing_images} images could not be saved.`)
        : (vi ? "Đã tải tuyến để dùng khi không có mạng." : "Tour saved for offline use."));
    } catch (e) {
      setOfflineMessage(e instanceof OfflineLimitError
        ? (vi ? "Đã đạt giới hạn 20 tuyến đã tải. Hãy xóa bớt một tuyến." : "You have reached the 20 saved tours limit. Remove one first.")
        : (vi ? "Chưa tải được tuyến. Kiểm tra kết nối và dung lượng trống rồi thử lại." : "The tour could not be saved. Check your connection and free storage, then retry."));
    } finally { setBusy(false); }
  }
  async function remove() {
    if (!tour || busy) return;
    setBusy(true);
    try {
      await removeOfflineTour(tour.id);
      setSaved(current => current.filter(item => item.tour.id !== tour.id));
      setOfflineMessage(vi ? "Đã xóa bản tải của tuyến này." : "The saved copy of this tour was removed.");
    } catch {
      setOfflineMessage(vi ? "Chưa xóa được bản tải. Hãy thử lại." : "The saved copy could not be removed. Try again.");
    } finally { setBusy(false); }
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
    {offline && <p className="notice">{vi ? "Không có mạng. Đang hiển thị các tuyến đã tải trên trình duyệt này." : "You are offline. Showing tours saved in this browser."}</p>}
    {!items.length ? <div className="empty"><Route size={36}/><h2>{vi ? "Các tuyến đang được chuẩn bị" : "Tours are on their way"}</h2><p>{vi ? "Tuyến sẽ xuất hiện sau khi được kiểm tra và công bố." : "Tours appear here after review and publication."}</p></div> :
      <div className="tour-grid">{items.map(item => {
        const status = offlineTourStatus(saved.find(entry => entry.tour.id === item.id) ?? null, item);
        return <article className="tour-card" key={item.id}>
          <Route size={26} aria-hidden="true"/><h2>{item.name}</h2><p>{item.description}</p>
          <p className="tour-meta"><Clock3 size={16} aria-hidden="true"/>{item.duration_minutes} {vi ? "phút dự kiến" : "estimated min"} · {item.stop_count} {vi ? "điểm dừng" : "stops"}</p>
          {status !== "none" && <p className="tour-saved"><Download size={15} aria-hidden="true"/>{status === "current"
            ? (vi ? "Đã tải để dùng ngoại tuyến" : "Saved for offline use")
            : (vi ? "Đã tải · có phiên bản mới" : "Saved · update available")}</p>}
          <button className="button" onClick={() => onOpen(item.id)}>{vi ? "Xem tuyến" : "View tour"}</button>
        </article>;
      })}</div>}
  </section>;
  if (!tour) return null;
  const available = languages.length ? languages : copy?.languages ?? [];
  const language = available.find(item => item.code === locale);
  const narration = stop?.poi.translations[locale];
  const completed = progress?.status === "completed";
  const status = offline ? "current" : offlineTourStatus(copy, tour);
  const savedDate = copy && new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", { dateStyle: "short", timeStyle: "short" })
    .format(copy.saved_at);
  return <section className="tours" aria-labelledby="tour-title">
    <button className="back" onClick={onBack}><ArrowLeft size={16}/>{vi ? "Tất cả tuyến" : "All tours"}</button>
    <span className="eyebrow">{vi ? "TUYẾN THAM QUAN" : "WALKING TOUR"}</span>
    <h1 id="tour-title">{tour.name}</h1><p>{tour.description}</p>
    <p className="tour-meta"><Clock3 size={16}/>{tour.duration_minutes} {vi ? "phút dự kiến" : "estimated min"} · {tour.stop_count} {vi ? "điểm dừng" : "stops"}</p>
    <p className="tour-device-note">{vi ? "Tiến độ được lưu trên trình duyệt này, không cần đăng nhập. Tải tuyến để đọc và nghe khi không có mạng; bản đồ và chỉ đường vẫn cần mạng." : "Progress is saved in this browser, without signing in. Save the tour to read and listen offline; maps and directions still need a connection."}</p>
    {offline && copy && <p className="notice">{vi ? `Không có mạng. Đang dùng bản đã tải lúc ${savedDate}.` : `You are offline. Using the copy saved on ${savedDate}.`}</p>}
    <div className="tour-offline" aria-label={vi ? "Dùng ngoại tuyến" : "Offline use"} role="group">
      {status === "none" ? <button className="button secondary" disabled={busy || !offlineSupported()} onClick={() => void download()}>
        <Download size={16} aria-hidden="true"/>{busy ? (vi ? "Đang tải…" : "Saving…") : (vi ? "Tải để dùng ngoại tuyến" : "Save for offline use")}
      </button> : <>
        <span>{status === "outdated"
          ? (vi ? "Bản đã tải là phiên bản cũ của tuyến." : "Your saved copy is an older version of this tour.")
          : (vi ? `Đã tải · ${formatBytes(copy?.bytes ?? 0, uiLocale)} · ${savedDate}` : `Saved · ${formatBytes(copy?.bytes ?? 0, uiLocale)} · ${savedDate}`)}</span>
        {status === "outdated" && <button className="button secondary" disabled={busy} onClick={() => void download()}>
          <RefreshCw size={15} aria-hidden="true"/>{vi ? "Cập nhật bản tải" : "Update saved copy"}</button>}
        {!offline && <button className="button secondary" disabled={busy} onClick={() => void remove()}>
          <Trash2 size={15} aria-hidden="true"/>{vi ? "Xóa bản tải" : "Remove saved copy"}</button>}
      </>}
      {!!copy?.missing_images && status !== "none" && <span>{vi ? `${copy.missing_images} ảnh chưa có trong bản tải.` : `${copy.missing_images} images are missing from the saved copy.`}</span>}
      <span className="tour-offline-message" aria-live="polite">{offlineMessage}</span>
    </div>
    {storageError && <p className="notice" role="alert">{vi ? "Trình duyệt chưa lưu được tiến độ. Bạn vẫn có thể tiếp tục trong phiên này." : "Progress could not be saved. You can continue in this session."}</p>}
    {changedRelease && !progress && <p className="notice" role="status">{vi ? "Tiến độ cũ không khớp phiên bản tuyến hiện tại. Hãy bắt đầu lại với tuyến này." : "Saved progress does not match this tour version. Start this version again."}</p>}
    {!progress ? <>
      <ol className="tour-preview">{tour.stops.map(item => <li key={item.poi.id}><strong>{item.poi.name}</strong><span>{item.poi.address}</span></li>)}</ol>
      <button className="button" onClick={begin}>{vi ? "Bắt đầu tham quan" : "Start tour"}</button>
    </> : completed ? <div className="tour-finished" role="status">
      <Check size={36} aria-hidden="true"/><h2 ref={focus} tabIndex={-1}>{vi ? "Bạn đã hoàn thành tuyến tham quan!" : "You have completed this tour!"}</h2>
      <p>{vi ? "Cảm ơn bạn đã khám phá những câu chuyện Sài Gòn." : "Thank you for exploring Saigon's stories."}</p>
      <button className="button" onClick={begin}>{vi ? "Tham quan lại" : "Restart tour"}</button>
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
          <SpeechPlayer key={`${stop.poi.id}-${locale}`} text={narration.text} speechLocale={language.speech_locale} uiLocale={vi ? "vi" : "en"}
            onStarted={() => recordEngagement(stop.poi.id, "listen")}
            onError={() => { void journeys.add(playbackErrorEvent(progress, stop.poi.id)); }}/>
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
