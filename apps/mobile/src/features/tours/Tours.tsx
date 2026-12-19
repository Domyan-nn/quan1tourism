import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  completeTourStop, createTourProgress, formatBytes, journeyEvents, offlineTourStatus, offlineTourSummary,
  parseTourProgress, playbackErrorEvent, selectTourStop, tourProgressKey,
  type Language, type OfflineTourPackage, type PublicPoi, type PublicTour, type TourProgress, type TourSummary,
} from "@quan1/contracts";
import { ApiError, engagement, imageUrl, request } from "../../services/api";
import { Narrator, type PlaybackState } from "../narration/narrator";
import { journeys, newRunId } from "./journeys";
import { OfflineLimitError, listOfflineTours, removeOfflineTour, saveOfflineTour, savedImageUri } from "./offline";

let progressWrites: Promise<unknown> = Promise.resolve();

function Button({ children, onPress, primary = false, disabled = false, selected = false }: {
  children: string; onPress(): void; primary?: boolean; disabled?: boolean; selected?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, selected && s.selected, primary && s.primary, (pressed || disabled) && s.dim]}>
    <Text style={[s.buttonText, primary && s.white]}>{children}</Text>
  </Pressable>;
}

export function Tours({ vi, locale, languages, narrator, playback, onExit, onNavigate }: {
  vi: boolean; locale: string; languages: Language[]; narrator: Narrator;
  playback: PlaybackState; onExit(): void; onNavigate(): void;
}) {
  const [items, setItems] = useState<TourSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tour, setTour] = useState<PublicTour | null>(null);
  const [progress, setProgress] = useState<TourProgress | null>(null);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"unavailable" | "network" | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [olderProgress, setOlderProgress] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [retry, setRetry] = useState(0);
  // Saved packages; `offline` means the screen shows a saved copy, not the server.
  const [saved, setSaved] = useState<OfflineTourPackage[]>([]);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState("");
  const mounted = useRef(true);
  const viewGeneration = useRef(0);
  const writing = useRef(false);
  const playing = useRef<string | null>(null);
  const copy = tour ? saved.find(item => item.tour.id === tour.id) ?? null : null;
  const available = languages.length ? languages : copy?.languages ?? [];
  const language = available.find(item => item.code === locale);

  useEffect(() => {
    mounted.current = true;
    void journeys.flush();
    // Queued actions taken without a connection are sent when the app returns.
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void journeys.flush(); });
    return () => { mounted.current = false; subscription.remove(); void narrator.stop().catch(() => {}); };
  }, [narrator]);

  useEffect(() => {
    const controller = new AbortController();
    const generation = ++viewGeneration.current;
    writing.current = false;
    setLoading(true); setError(null); setStarted(false); setTour(null);
    setProgress(null); setStorageError(false); setOlderProgress(false); setSaving(false); setMapError(false);
    setOffline(false); setOfflineMessage("");
    void narrator.stop().catch(() => {});
    const current = () => !controller.signal.aborted && generation === viewGeneration.current;
    void (async () => {
      try {
        const downloads = await listOfflineTours().catch(() => []);
        if (!current()) return;
        setSaved(downloads);
        if (!selectedId) {
          try {
            const data = await request<{ items: TourSummary[] }>("/tours", { signal: controller.signal });
            if (current()) setItems(data.items);
          } catch (cause) {
            if (cause instanceof ApiError || !downloads.length) throw cause;
            if (current()) { setItems(downloads.map(offlineTourSummary)); setOffline(true); }
          }
          return;
        }
        let data: PublicTour;
        try {
          data = await request<PublicTour>(`/tours/${encodeURIComponent(selectedId)}`, { signal: controller.signal });
        } catch (cause) {
          const download = downloads.find(item => item.tour.id === selectedId);
          // Withdrawn content must not stay readable from a download.
          if (cause instanceof ApiError && cause.status === 404 && download) {
            await removeOfflineTour(selectedId).catch(() => {});
            if (current()) setSaved(items => items.filter(item => item.tour.id !== selectedId));
          }
          if (cause instanceof ApiError || !download || !current()) throw cause;
          data = download.tour;
          setOffline(true);
        }
        if (!current()) return;
        if (!data.stops.length) { setError("unavailable"); return; }
        setTour(data);
        try {
          await progressWrites;
          if (!current()) return;
          const raw = await SecureStore.getItemAsync(tourProgressKey(data.id));
          if (!current()) return;
          const restored = parseTourProgress(raw, data);
          setProgress(restored);
          setOlderProgress(!!raw && !restored);
        } catch {
          if (current()) setStorageError(true);
        }
      } catch (cause) {
        if (current()) setError(cause instanceof ApiError && cause.status === 404 ? "unavailable" : "network");
      } finally {
        if (current()) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [selectedId, retry, narrator]);

  useEffect(() => { void narrator.stop().catch(() => {}); }, [locale, narrator]);

  function stop() { void narrator.stop().catch(() => {}); }
  function back() {
    stop();
    if (selectedId) { setSelectedId(null); onNavigate(); }
    else onExit();
  }
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => subscription.remove();
  }, [selectedId, onExit, narrator]);

  // Retain in-memory progress if secure device storage fails. The visitor can
  // retry the same write; UI controls cannot race another progress operation.
  async function persist(next: TourProgress) {
    if (!tour || writing.current) return;
    const generation = viewGeneration.current;
    writing.current = true;
    void journeys.add(journeyEvents(progress, next));
    setProgress(next); setSaving(true); setStorageError(false); setOlderProgress(false);
    try {
      const write = () => SecureStore.setItemAsync(tourProgressKey(tour.id), JSON.stringify(next), {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
      const pending = progressWrites.then(write, write);
      progressWrites = pending.catch(() => {});
      await pending;
    } catch {
      if (mounted.current && generation === viewGeneration.current) setStorageError(true);
    } finally {
      if (mounted.current && generation === viewGeneration.current) {
        writing.current = false;
        setSaving(false);
      }
    }
  }

  function start() {
    if (!tour || writing.current) return;
    stop(); setStarted(true);
    if (!progress) void persist(createTourProgress(tour, Date.now(), newRunId()));
    onNavigate();
  }
  function choose(index: number) {
    if (!tour || !progress || writing.current) return;
    stop(); setMapError(false);
    void persist(selectTourStop(tour, progress, index));
  }
  function complete() {
    if (!tour || !progress || writing.current) return;
    stop(); setMapError(false);
    void persist(completeTourStop(tour, progress));
    onNavigate();
  }
  function play(poi: PublicPoi) {
    const text = poi.translations[locale];
    if (!language || !text?.tts_ready || !text.text.trim()) return;
    playing.current = poi.id;
    void narrator.play(text.text, language.speech_locale, () => { void engagement(poi.id, "listen"); });
  }
  // Only playback the visitor started on this screen; a missing voice is shown separately.
  useEffect(() => {
    if (playback === "error" && playing.current) void journeys.add(playbackErrorEvent(progress, playing.current));
    if (playback !== "loading" && playback !== "speaking") playing.current = null;
  }, [playback]);
  async function download() {
    if (!tour || busy) return;
    setBusy(true); setOfflineMessage("");
    try {
      const result = await saveOfflineTour(tour, available);
      if (!mounted.current) return;
      setSaved(current => [result, ...current.filter(item => item.tour.id !== result.tour.id)]);
      setOfflineMessage(result.missing_images
        ? (vi ? `Đã tải tuyến; ${result.missing_images} ảnh chưa tải được.` : `Tour saved; ${result.missing_images} images could not be saved.`)
        : (vi ? "Đã tải tuyến để dùng khi không có mạng." : "Tour saved for offline use."));
    } catch (cause) {
      if (mounted.current) setOfflineMessage(cause instanceof OfflineLimitError
        ? (vi ? "Đã đạt giới hạn 20 tuyến đã tải. Hãy xóa bớt một tuyến." : "You have reached the 20 saved tours limit. Remove one first.")
        : (vi ? "Chưa tải được tuyến. Kiểm tra kết nối và dung lượng trống rồi thử lại." : "The tour could not be saved. Check your connection and free storage, then retry."));
    } finally { if (mounted.current) setBusy(false); }
  }
  async function remove() {
    if (!tour || busy) return;
    setBusy(true);
    try {
      await removeOfflineTour(tour.id);
      if (!mounted.current) return;
      setSaved(current => current.filter(item => item.tour.id !== tour.id));
      setOfflineMessage(vi ? "Đã xóa bản tải của tuyến này." : "The saved copy of this tour was removed.");
    } catch {
      if (mounted.current) setOfflineMessage(vi ? "Chưa xóa được bản tải. Hãy thử lại." : "The saved copy could not be removed. Try again.");
    } finally { if (mounted.current) setBusy(false); }
  }

  const active = progress && started && progress.status !== "completed" ? tour?.stops[progress.current_index]?.poi : null;
  useEffect(() => {
    if (active) void engagement(active.id, "view");
  }, [active?.id]);

  if (loading) return <View style={s.empty}><ActivityIndicator color="#31523d" size="large"/>
    <Text style={s.body}>{vi ? "Đang tải tuyến tham quan…" : "Loading tours…"}</Text></View>;
  if (error) return <View style={s.notice}>
    <Text accessibilityRole="alert" style={s.body}>{error === "unavailable"
      ? vi ? "Tuyến này hiện không còn công khai. Hãy chọn một tuyến khác." : "This tour is no longer available. Please choose another tour."
      : vi ? "Chưa tải được tuyến tham quan. Kiểm tra kết nối rồi thử lại." : "Could not load tours. Check your connection and retry."}</Text>
    <Button onPress={() => setRetry(value => value + 1)}>{vi ? "Thử lại" : "Retry"}</Button>
    <Button onPress={back}>{selectedId ? (vi ? "← Các tuyến tham quan" : "← All tours") : (vi ? "← Địa điểm" : "← Places")}</Button>
  </View>;

  if (!tour) return <View style={s.section}>
    <Text accessibilityRole="header" style={s.title}>{vi ? "Tuyến tham quan" : "Tours"}</Text>
    <Text style={s.body}>{vi ? "Chọn một tuyến đã được kiểm tra và khám phá từng điểm theo nhịp bước của bạn." : "Choose a reviewed route and explore its stops at your own pace."}</Text>
    <Text style={s.small}>{vi ? "Tiến độ được lưu trên thiết bị này, không cần đăng nhập. Tải tuyến để đọc và nghe khi không có mạng." : "Progress is saved on this device without signing in. Save a tour to read and listen without a connection."}</Text>
    {offline && <Text style={s.notice}>{vi ? "Không có mạng. Đang hiển thị các tuyến đã tải trên thiết bị này." : "You are offline. Showing tours saved on this device."}</Text>}
    {!items.length && <View style={s.notice}><Text style={s.body}>{vi ? "Các tuyến đang được chuẩn bị. Bạn vẫn có thể khám phá từng địa điểm." : "Tours are being prepared. You can still explore individual places."}</Text>
      <Button onPress={() => setRetry(value => value + 1)}>{vi ? "Tải lại tuyến" : "Reload tours"}</Button>
      <Button onPress={onExit}>{vi ? "Xem địa điểm" : "Explore places"}</Button></View>}
    {items.map(item => { const savedStatus = offlineTourStatus(saved.find(entry => entry.tour.id === item.id) ?? null, item); return <View key={item.id} style={s.card}>
      <Text accessibilityRole="header" style={s.cardTitle}>{item.name}</Text>
      <Text style={s.small}>{item.stop_count} {vi ? "điểm dừng" : "stops"} · {item.duration_minutes} {vi ? "phút dự kiến" : "estimated minutes"}</Text>
      {!!item.description && <Text style={s.body}>{item.description}</Text>}
      {savedStatus !== "none" && <Text style={s.label}>{savedStatus === "current"
        ? (vi ? "✓ Đã tải để dùng ngoại tuyến" : "✓ Saved for offline use")
        : (vi ? "✓ Đã tải · có phiên bản mới" : "✓ Saved · update available")}</Text>}
      <Button primary onPress={() => { stop(); setSelectedId(item.id); onNavigate(); }}>{vi ? "Xem tuyến tham quan" : "View tour"}</Button>
    </View>; })}
  </View>;

  const narration = active?.translations[locale];
  const completedCount = progress?.completed_stop_ids.length ?? 0;
  const completed = progress?.status === "completed";
  const image = active ? savedImageUri(copy, active) ?? (active.image_id ? imageUrl(active.image_id) : active.source?.image_url) : null;
  const status = offline ? "current" : offlineTourStatus(copy, tour);
  const savedDate = copy ? new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", { dateStyle: "short", timeStyle: "short" }).format(copy.saved_at) : "";
  const coordinate = active && active.latitude !== null && active.longitude !== null &&
    Number.isFinite(active.latitude) && Number.isFinite(active.longitude) &&
    Math.abs(active.latitude) <= 90 && Math.abs(active.longitude) <= 180;
  const playbackMessage: Record<PlaybackState, string> = {
    idle: "", loading: vi ? "Đang chuẩn bị giọng đọc…" : "Preparing voice…",
    speaking: vi ? "Đang đọc thuyết minh" : "Reading narration",
    "missing-voice": vi ? "Thiết bị chưa có giọng phù hợp. Bạn vẫn có thể đọc bài hoặc cài thêm giọng trong cài đặt TTS." : "No matching voice is installed. You can still read the story or add a voice in device TTS settings.",
    error: vi ? "Chưa phát được giọng đọc. Kiểm tra âm lượng rồi thử lại." : "Speech could not start. Check your volume and retry.",
  };
  return <View style={s.section}>
    <Button onPress={back}>{vi ? "← Các tuyến tham quan" : "← All tours"}</Button>
    <Text accessibilityRole="header" style={s.title}>{tour.name}</Text>
    <Text style={s.small}>{tour.stop_count} {vi ? "điểm dừng" : "stops"} · {tour.duration_minutes} {vi ? "phút dự kiến" : "estimated minutes"}</Text>
    {!!tour.description && <Text style={s.body}>{tour.description}</Text>}
    <Text accessibilityLiveRegion="polite" style={s.label}>{vi ? `Đã hoàn tất ${completedCount}/${tour.stop_count} điểm dừng` : `${completedCount}/${tour.stop_count} stops completed`}</Text>
    <Text style={s.small}>{vi ? "Tiến độ chỉ lưu trên thiết bị này. Tải tuyến để đọc và nghe khi không có mạng; bản đồ cần mạng. Tự thuyết minh theo GPS tạm dừng khi xem tuyến." : "Progress is saved only on this device. Save the tour to read and listen offline; maps need a connection. GPS automatic narration is paused while viewing tours."}</Text>
    {offline && <Text style={s.notice}>{vi ? `Không có mạng. Đang dùng bản đã tải lúc ${savedDate}.` : `You are offline. Using the copy saved on ${savedDate}.`}</Text>}
    <View style={s.offline}>
      {status === "none" ? <Button disabled={busy} onPress={() => { void download(); }}>{busy ? (vi ? "Đang tải…" : "Saving…") : (vi ? "Tải để dùng ngoại tuyến" : "Save for offline use")}</Button> : <>
        <Text style={s.small}>{status === "outdated"
          ? (vi ? "Bản đã tải là phiên bản cũ của tuyến." : "Your saved copy is an older version of this tour.")
          : `${vi ? "Đã tải" : "Saved"} · ${formatBytes(copy?.bytes ?? 0, vi ? "vi" : "en")} · ${savedDate}`}</Text>
        {status === "outdated" && <Button disabled={busy} onPress={() => { void download(); }}>{vi ? "Cập nhật bản tải" : "Update saved copy"}</Button>}
        {!offline && <Button disabled={busy} onPress={() => { void remove(); }}>{vi ? "Xóa bản tải" : "Remove saved copy"}</Button>}
      </>}
      {!!copy?.missing_images && status !== "none" && <Text style={s.small}>{vi ? `${copy.missing_images} ảnh chưa có trong bản tải.` : `${copy.missing_images} images are missing from the saved copy.`}</Text>}
      {!!offlineMessage && <Text accessibilityLiveRegion="polite" style={s.small}>{offlineMessage}</Text>}
    </View>
    {olderProgress && <Text style={s.notice}>{vi ? "Tiến độ cũ không còn phù hợp với phiên bản tuyến hiện tại. Hãy bắt đầu lại để lưu theo tuyến này." : "Previous progress does not match this tour version. Start again to save progress for this route."}</Text>}
    {storageError && <View style={s.notice}>
      <Text accessibilityRole="alert" style={s.body}>{vi ? "Chưa lưu được tiến độ trên thiết bị. Bạn vẫn có thể tiếp tục trong phiên này; tiến độ có thể mất khi đóng ứng dụng." : "Progress could not be saved on this device. You can continue this session, but progress may be lost when the app closes."}</Text>
      {progress && <Button disabled={saving} onPress={() => { void persist(progress); }}>{vi ? "Thử lưu tiến độ" : "Retry saving progress"}</Button>}
    </View>}
    {saving && <Text accessibilityLiveRegion="polite" style={s.small}>{vi ? "Đang lưu tiến độ…" : "Saving progress…"}</Text>}
    {completed ? <View style={s.notice}>
      <Text accessibilityRole="header" style={s.cardTitle}>{vi ? "Bạn đã hoàn tất tuyến tham quan!" : "You have completed this tour!"}</Text>
      <Text style={s.body}>{vi ? "Cảm ơn bạn đã khám phá những câu chuyện Sài Gòn." : "Thank you for exploring Saigon's stories."}</Text>
      <Button primary disabled={saving} onPress={() => { stop(); setStarted(true); void persist(createTourProgress(tour, Date.now(), newRunId())); onNavigate(); }}>{vi ? "Bắt đầu lại tuyến" : "Restart tour"}</Button>
    </View> : !started && <Button primary disabled={saving} onPress={start}>{progress ? (vi ? "Tiếp tục tuyến tham quan" : "Continue tour") : (vi ? "Bắt đầu tuyến tham quan" : "Start tour")}</Button>}
    {active && <View style={s.card}>
      <Text style={s.label}>{vi ? `Điểm dừng ${progress!.current_index + 1}/${tour.stop_count}` : `Stop ${progress!.current_index + 1}/${tour.stop_count}`}</Text>
      {!!image && <Image source={{ uri: image }} accessibilityLabel={narration?.title || active.name} style={s.cover} resizeMode="cover"/>}
      <Text accessibilityRole="header" style={[s.cardTitle, language?.direction === "rtl" && s.rtl]}>{narration?.title || active.name}</Text>
      <Text style={s.body}>{active.address}</Text>
      {active.is_demo && <Text style={s.notice}>{vi ? "Nội dung mẫu; kiểm tra thông tin du lịch trước khi sử dụng." : "Sample content; verify travel information before use."}</Text>}
      {!!coordinate && <Button onPress={() => {
        setMapError(false);
        void Linking.openURL(`https://www.openstreetmap.org/?mlat=${active.latitude}&mlon=${active.longitude}#map=18/${active.latitude}/${active.longitude}`)
          .catch(() => { if (mounted.current) setMapError(true); });
      }}>{vi ? "Mở vị trí trên bản đồ" : "Open location on map"}</Button>}
      {mapError && <Text accessibilityRole="alert" style={s.small}>{vi ? "Chưa mở được bản đồ. Hãy thử lại hoặc dùng địa chỉ bên trên." : "Could not open the map. Retry or use the address above."}</Text>}
      <View style={s.player}>
        <Text style={s.label}>{vi ? "Nghe câu chuyện" : "Listen to the story"}</Text>
        <View style={s.row}>
          <Button primary disabled={!language || !narration?.tts_ready} onPress={() => play(active)}>{vi ? "▶ Nghe từ đầu" : "▶ Play from start"}</Button>
          <Button disabled={!narrator.busy} onPress={stop}>{vi ? "■ Dừng" : "■ Stop"}</Button>
        </View>
        {!!playbackMessage[playback] && <Text accessibilityLiveRegion="polite" style={s.small}>{playbackMessage[playback]}</Text>}
      </View>
      <Text selectable style={[s.story, language?.direction === "rtl" && s.rtl]}>{narration?.text || (vi ? "Chưa có bài thuyết minh cho ngôn ngữ này. Hãy chọn ngôn ngữ khác." : "No story is available in this language. Please choose another language.")}</Text>
      {active.source && <View style={s.notice}>
        <Text selectable style={s.small}>{vi ? "Nguồn" : "Source"}: {active.source.title}{"\n"}{active.source.url}{"\n"}{active.source.license}</Text>
        {!active.image_id && !!active.source.image_url && <Text selectable style={s.small}>{vi ? "Ảnh" : "Image"}: {active.source.image_author} · {active.source.image_license}{"\n"}{active.source.image_page_url}</Text>}
      </View>}
      {progress!.completed_stop_ids.includes(active.id)
        ? <Text style={s.label}>{vi ? "✓ Điểm dừng này đã hoàn tất." : "✓ This stop is complete."}</Text>
        : <Button primary disabled={saving} onPress={complete}>{completedCount + 1 === tour.stop_count ? (vi ? "Hoàn tất điểm dừng & kết thúc tuyến" : "Complete stop & finish tour") : (vi ? "Hoàn tất điểm dừng & đi tiếp" : "Complete stop & continue")}</Button>}
    </View>}
    <Text accessibilityRole="header" style={s.cardTitle}>{vi ? "Các điểm trong tuyến" : "Stops on this tour"}</Text>
    {tour.stops.map((stop, index) => <Button key={stop.poi.id}
      selected={started && progress?.current_index === index}
      disabled={!started || completed || saving}
      onPress={() => choose(index)}>
      {`${progress?.completed_stop_ids.includes(stop.poi.id) ? "✓ " : ""}${index + 1}. ${stop.poi.translations[locale]?.title || stop.poi.name}`}
    </Button>)}
  </View>;
}

const s = StyleSheet.create({
  section: { gap: 16 }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  empty: { paddingVertical: 40, alignItems: "center", gap: 15 },
  card: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#dce5d3", borderRadius: 20, padding: 16, gap: 12 },
  notice: { backgroundColor: "#eaf0df", borderRadius: 16, padding: 16, gap: 10, color: "#425b45", fontSize: 16, lineHeight: 25 },
  title: { fontSize: 32, lineHeight: 43, fontWeight: "700", color: "#294735" },
  cardTitle: { fontSize: 23, color: "#294735", fontWeight: "700", lineHeight: 32 },
  body: { fontSize: 17, color: "#425b45", lineHeight: 27 }, small: { fontSize: 14, color: "#52664d", lineHeight: 23 },
  label: { fontSize: 16, color: "#31523d", fontWeight: "600", lineHeight: 25 },
  button: { minHeight: 46, paddingVertical: 12, paddingHorizontal: 15, borderRadius: 20, borderWidth: 1, borderColor: "#a6b793", alignItems: "center", justifyContent: "center", backgroundColor: "#ffffff", flexShrink: 1 },
  selected: { backgroundColor: "#edf2e4", borderColor: "#31523d", borderWidth: 2 },
  primary: { backgroundColor: "#31523d", borderColor: "#31523d" },
  buttonText: { color: "#294735", fontSize: 16, fontWeight: "600", textAlign: "center" },
  white: { color: "#ffffff" }, dim: { opacity: 0.55 },
  cover: { width: "100%", height: 195, borderRadius: 14, backgroundColor: "#dce5d3" },
  player: { backgroundColor: "#edf2e4", borderRadius: 16, padding: 16, gap: 12 },
  offline: { borderWidth: 1, borderStyle: "dashed", borderColor: "#a6b793", borderRadius: 16, padding: 14, gap: 10 },
  story: { fontSize: 19, lineHeight: 33, color: "#294735" }, rtl: { writingDirection: "rtl", textAlign: "right" },
});
