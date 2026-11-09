import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { ArrowDown, ArrowUp, MapPin, Plus, Route, Trash2 } from "lucide-react";
import { api, uiMessage } from "@quan1/api-client";
import type { AdminTour, Page, Poi } from "@quan1/contracts";
import { Dialog, Empty, Loading } from "../../shared/components";
import type { UiLocale } from "../../shared/i18n";
import "./tours.css";

type TourForm = Pick<
  AdminTour,
  "name" | "description" | "duration_minutes" | "stops"
>;
const blank = (): TourForm => ({
  name: "",
  description: "",
  duration_minutes: 60,
  stops: [],
});
const values = (tour: AdminTour): TourForm => ({
  name: tour.name,
  description: tour.description,
  duration_minutes: tour.duration_minutes,
  stops: [...tour.stops],
});

async function allPlaces(signal: AbortSignal): Promise<Poi[]> {
  const result: Poi[] = [];
  let page = 1;
  while (!signal.aborted) {
    const data = await api<Page<Poi>>(
      `/admin/pois?page_size=100&page=${page}&sort=name`,
      { signal },
    );
    result.push(...data.items);
    if (result.length >= data.total || data.items.length === 0) break;
    page++;
  }
  return result;
}

export function TourManager({
  locale,
  canEdit,
  navigationGuard,
}: {
  locale: UiLocale;
  canEdit: boolean;
  navigationGuard: RefObject<() => boolean>;
}) {
  const vi = locale === "vi";
  const [tours, setTours] = useState<AdminTour[]>([]);
  const [places, setPlaces] = useState<Poi[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [saved, setSaved] = useState<AdminTour | null>(null);
  const [form, setForm] = useState<TourForm | null>(null);
  const [baseline, setBaseline] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [addId, setAddId] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = form !== null && JSON.stringify(form) !== baseline;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    Promise.all([
      api<{ items: AdminTour[] }>("/admin/tours", {
        signal: controller.signal,
      }),
      allPlaces(controller.signal),
    ])
      .then(([data, poiList]) => {
        if (controller.signal.aborted) return;
        setTours(data.items);
        setPlaces(poiList);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setLoadError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    navigationGuard.current = () =>
      !busy &&
      (!dirty ||
        window.confirm(
          vi
            ? "Bạn có thay đổi tuyến tham quan chưa lưu. Rời trang và bỏ các thay đổi này?"
            : "You have unsaved tour changes. Leave and discard them?",
        ));
    return () => {
      navigationGuard.current = () => true;
    };
  }, [navigationGuard, dirty, busy, vi]);

  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirty || busy) event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, busy]);

  function open(tour: AdminTour | null) {
    if (!navigationGuard.current()) return;
    const next = tour ? values(tour) : blank();
    setSaved(tour);
    setForm(next);
    setBaseline(JSON.stringify(next));
    setError("");
    setMessage("");
    setConfirmed(false);
    setAddId("");
    setPlaceQuery("");
    requestAnimationFrame(() => heading.current?.focus());
  }

  function change(patch: Partial<TourForm>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setConfirmed(false);
    setMessage("");
  }

  function accept(tour: AdminTour, text: string) {
    const next = values(tour);
    setSaved(tour);
    setForm(next);
    setBaseline(JSON.stringify(next));
    setConfirmed(false);
    setTours((current) => [
      tour,
      ...current.filter((item) => item.id !== tour.id),
    ]);
    setMessage(text);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || !canEdit || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const tour = await api<AdminTour>(
        saved ? `/admin/tours/${encodeURIComponent(saved.id)}` : "/admin/tours",
        {
          method: saved ? "PUT" : "POST",
          body: JSON.stringify({ ...form, revision: saved?.revision ?? 1 }),
        },
      );
      accept(
        tour,
        vi ? "Đã lưu bản nháp tuyến tham quan." : "Tour draft saved.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "publish" | "archive") {
    if (
      !saved ||
      !canEdit ||
      dirty ||
      busy ||
      (action === "publish" && (!confirmed || saved.status === "published"))
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const tour = await api<AdminTour>(
        `/admin/tours/${encodeURIComponent(saved.id)}/${action}`,
        {
          method: "POST",
          body: JSON.stringify({
            revision: saved.revision,
            ...(action === "publish" ? { confirmed_review: true } : {}),
          }),
        },
      );
      accept(
        tour,
        action === "publish"
          ? vi
            ? "Đã công bố tuyến tham quan."
            : "Tour published."
          : vi
            ? "Đã ẩn tuyến tham quan khỏi trang du khách."
            : "Tour hidden from visitors.",
      );
      setArchiveOpen(false);
    } catch (e) {
      setError((e as Error).message);
      setArchiveOpen(false);
    } finally {
      setBusy(false);
    }
  }

  async function reloadCurrent() {
    if (!saved || !navigationGuard.current()) return;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    try {
      const [data, poiList] = await Promise.all([
        api<{ items: AdminTour[] }>("/admin/tours", {
          signal: controller.signal,
        }),
        allPlaces(controller.signal),
      ]);
      const latest = data.items.find((item) => item.id === saved.id);
      if (!latest)
        throw new Error(
          vi
            ? "Tuyến tham quan không còn trong danh sách. Hãy mở lại trang."
            : "This tour is no longer listed. Reopen the page.",
        );
      setTours(data.items);
      setPlaces(poiList);
      accept(
        latest,
        vi
          ? "Đã tải phiên bản mới nhất. Kiểm tra trước khi chỉnh sửa lại."
          : "Latest version loaded. Review it before editing again.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, offset: number) {
    if (!form) return;
    const next = [...form.stops];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    change({ stops: next });
  }

  function status(tour: AdminTour) {
    if (tour.has_published)
      return tour.status === "published"
        ? vi
          ? "Đang công bố"
          : "Published"
        : vi
          ? "Nháp · có bản công khai"
          : "Draft · public version retained";
    return tour.status === "archived"
      ? vi
        ? "Đã ẩn"
        : "Hidden"
      : vi
        ? "Bản nháp"
        : "Draft";
  }

  const available = places.filter(
    (poi) =>
      poi.has_published &&
      poi.status !== "archived" &&
      !form?.stops.includes(poi.id),
  );
  const query = placeQuery.trim().toLocaleLowerCase();
  const filtered = available.filter((poi) =>
    `${poi.name} ${poi.address}`.toLocaleLowerCase().includes(query),
  );

  return (
    <section
      className="tour-manager"
      aria-label={vi ? "Quản lý tuyến tham quan" : "Tour management"}
    >
      <div className="tour-toolbar">
        <p>
          {vi
            ? "Sắp xếp các địa điểm đã công bố thành một hành trình đi bộ."
            : "Arrange published places into a walking tour."}
        </p>
        {canEdit && (
          <button
            className="button primary"
            onClick={() => open(null)}
            disabled={busy || loading || !!loadError}
          >
            <Plus size={18} />
            {vi ? "Thêm tuyến tham quan" : "Add tour"}
          </button>
        )}
      </div>
      {!canEdit && (
        <p className="notice info">
          {vi
            ? "Bạn có thể xem tuyến tham quan. Quản trị viên quản lý và công bố tuyến."
            : "You can view tours. An administrator manages and publishes them."}
        </p>
      )}
      {loading ? (
        <Loading text={vi ? "Đang tải tuyến tham quan…" : "Loading tours…"} />
      ) : loadError ? (
        <div className="notice error" role="alert">
          <span>{uiMessage(loadError, locale)}</span>
          <button
            className="button small"
            onClick={() => setRetry((n) => n + 1)}
          >
            {vi ? "Thử lại" : "Try again"}
          </button>
        </div>
      ) : (
        <div className="tour-layout">
          <section
            className="panel tour-list"
            aria-label={vi ? "Danh sách tuyến tham quan" : "Tour list"}
          >
            <h2>{vi ? "Các tuyến tham quan" : "Tours"}</h2>
            {tours.length ? (
              <ul>
                {tours.map((tour) => (
                  <li key={tour.id}>
                    <button
                      className={`tour-list-item${saved?.id === tour.id ? " selected" : ""}`}
                      aria-current={saved?.id === tour.id ? "true" : undefined}
                      onClick={() => open(tour)}
                      disabled={busy}
                    >
                      <Route size={20} aria-hidden="true" />
                      <span>
                        <strong>{tour.name}</strong>
                        <small>
                          {tour.stops.length} {vi ? "điểm dừng" : "stops"} ·{" "}
                          {tour.duration_minutes} {vi ? "phút" : "min"}
                        </small>
                        <small>{status(tour)}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tour-hint">
                {vi
                  ? "Chưa có tuyến tham quan. Bắt đầu bằng hai địa điểm đã công bố."
                  : "No tours yet. Start with two published places."}
              </p>
            )}
          </section>
          {form ? (
            <section
              className="panel tour-editor"
              aria-labelledby="tour-editor-title"
            >
              <h2 id="tour-editor-title" ref={heading} tabIndex={-1}>
                {saved ? saved.name : vi ? "Tuyến tham quan mới" : "New tour"}
              </h2>
              {saved && (
                <p className="tour-hint">
                  {status(saved)} · {vi ? "Phiên bản nháp" : "Draft revision"}{" "}
                  {saved.revision}
                </p>
              )}
              {saved?.has_published &&
                (dirty || saved.status !== "published") && (
                  <p className="notice info">
                    {vi
                      ? "Bản công khai trước đó vẫn phục vụ du khách. Các thay đổi chỉ xuất hiện khi bạn công bố lại tuyến."
                      : "Visitors still see the previous public version. Changes appear only after you publish the tour again."}
                  </p>
                )}
              {error && (
                <div className="notice error" role="alert">
                  <span>{uiMessage(error, locale)}</span>
                  {saved && (
                    <button
                      type="button"
                      className="button small"
                      onClick={() => void reloadCurrent()}
                      disabled={busy}
                    >
                      {vi ? "Tải lại bản mới nhất" : "Reload latest version"}
                    </button>
                  )}
                </div>
              )}
              {message && (
                <p className="notice success" role="status">
                  {message}
                </p>
              )}
              <form onSubmit={save}>
                <fieldset disabled={busy || !canEdit}>
                  <legend className="sr-only">
                    {vi ? "Thông tin tuyến tham quan" : "Tour details"}
                  </legend>
                  <label className="field-label">
                    {vi ? "Tên tuyến tham quan" : "Tour name"}
                    <input
                      className="input"
                      required
                      maxLength={180}
                      value={form.name}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <label className="field-label">
                    {vi ? "Giới thiệu tuyến" : "Tour description"}
                    <textarea
                      className="input"
                      rows={4}
                      maxLength={2000}
                      value={form.description}
                      onChange={(e) => change({ description: e.target.value })}
                    />
                  </label>
                  <label className="field-label tour-duration">
                    {vi
                      ? "Thời lượng dự kiến (phút)"
                      : "Estimated duration (minutes)"}
                    <input
                      className="input"
                      type="number"
                      min={5}
                      max={1440}
                      step={1}
                      required
                      value={
                        Number.isNaN(form.duration_minutes)
                          ? ""
                          : form.duration_minutes
                      }
                      onChange={(e) =>
                        change({ duration_minutes: e.target.valueAsNumber })
                      }
                    />
                  </label>
                  <h3>{vi ? "Thứ tự điểm dừng" : "Stop order"}</h3>
                  <p className="tour-hint">
                    {vi
                      ? "Cần ít nhất hai điểm dừng khi công bố, tối đa 30 điểm. Kiểm tra tuyến đi bộ, vị trí và nội dung trước khi duyệt."
                      : "Publishing needs at least two stops, up to 30. Review the walking route, coordinates and content before approval."}
                  </p>
                  {form.stops.length ? (
                    <ol
                      className="tour-stops"
                      aria-label={vi ? "Thứ tự điểm dừng" : "Stop order"}
                    >
                      {form.stops.map((id, index) => {
                        const poi = places.find((item) => item.id === id);
                        const name =
                          poi?.name ??
                          (vi
                            ? "Địa điểm không còn trong danh sách"
                            : "Place no longer available");
                        return (
                          <li key={id}>
                            <span
                              className="tour-stop-number"
                              aria-hidden="true"
                            >
                              {index + 1}
                            </span>
                            <div className="tour-stop-copy">
                              <strong>{name}</strong>
                              <small>{poi?.address}</small>
                              {(!poi ||
                                !poi.has_published ||
                                poi.status === "archived") && (
                                <small className="tour-stop-warning">
                                  {vi
                                    ? "Địa điểm chưa công khai; hãy công bố hoặc bỏ khỏi tuyến."
                                    : "This place is unavailable to visitors. Publish it or remove it."}
                                </small>
                              )}
                            </div>
                            {canEdit && (
                              <div className="tour-stop-actions">
                                <button
                                  type="button"
                                  className="icon-button"
                                  disabled={index === 0}
                                  aria-label={`${vi ? "Đưa lên" : "Move up"}: ${name}`}
                                  onClick={() => move(index, -1)}
                                >
                                  <ArrowUp size={18} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-button"
                                  disabled={index === form.stops.length - 1}
                                  aria-label={`${vi ? "Đưa xuống" : "Move down"}: ${name}`}
                                  onClick={() => move(index, 1)}
                                >
                                  <ArrowDown size={18} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-button"
                                  aria-label={`${vi ? "Bỏ điểm dừng" : "Remove stop"}: ${name}`}
                                  onClick={() =>
                                    change({
                                      stops: form.stops.filter(
                                        (item) => item !== id,
                                      ),
                                    })
                                  }
                                >
                                  <Trash2 size={18} />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="tour-hint">
                      {vi ? "Chưa chọn điểm dừng." : "No stops selected."}
                    </p>
                  )}
                  {canEdit && (
                    <div className="tour-add-stop">
                      <label className="field-label">
                        {vi ? "Tìm địa điểm để thêm" : "Find a place to add"}
                        <input
                          className="input"
                          type="search"
                          value={placeQuery}
                          onChange={(e) => {
                            setPlaceQuery(e.target.value);
                            setAddId("");
                          }}
                          placeholder={
                            vi ? "Tên hoặc địa chỉ" : "Name or address"
                          }
                        />
                      </label>
                      <label className="field-label">
                        {vi ? "Địa điểm đã công bố" : "Published place"}
                        <select
                          className="input"
                          value={addId}
                          onChange={(e) => setAddId(e.target.value)}
                          disabled={form.stops.length >= 30 || !filtered.length}
                        >
                          <option value="">
                            {vi ? "Chọn địa điểm" : "Choose a place"}
                          </option>
                          {filtered.map((poi) => (
                            <option key={poi.id} value={poi.id}>
                              {poi.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="button secondary"
                        type="button"
                        disabled={!addId || form.stops.length >= 30}
                        onClick={() => {
                          if (available.some((poi) => poi.id === addId))
                            change({ stops: [...form.stops, addId] });
                          setAddId("");
                        }}
                      >
                        <MapPin size={17} />
                        {vi ? "Thêm điểm dừng" : "Add stop"}
                      </button>
                      {!available.length && (
                        <p className="tour-hint">
                          {vi
                            ? "Không còn địa điểm công khai để thêm. Hãy công bố địa điểm trong mục Địa điểm trước."
                            : "No more published places to add. Publish places in Places first."}
                        </p>
                      )}
                    </div>
                  )}
                </fieldset>
                {canEdit && (
                  <div className="tour-save-actions">
                    <button
                      className="button primary"
                      type="submit"
                      disabled={
                        busy ||
                        (!!saved && !dirty && saved.status !== "published")
                      }
                    >
                      {busy
                        ? vi
                          ? "Đang xử lý…"
                          : "Working…"
                        : vi
                          ? "Lưu bản nháp tuyến"
                          : "Save tour draft"}
                    </button>
                    {dirty && (
                      <span role="status">
                        {vi ? "Có thay đổi chưa lưu" : "Unsaved changes"}
                      </span>
                    )}
                  </div>
                )}
              </form>
              {canEdit && saved && (
                <div className="tour-publication">
                  <h3>{vi ? "Kiểm tra và công bố" : "Review and publish"}</h3>
                  <p className="tour-hint">
                    {vi
                      ? "Công bố tạo phiên bản cố định của tuyến và các bài thuyết minh. Nếu một điểm bị ẩn, tuyến cũng ngừng phục vụ du khách."
                      : "Publishing creates a fixed version of the route and its stories. Hiding a stop also makes the tour unavailable to visitors."}
                  </p>
                  <label className="language-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={
                        busy ||
                        dirty ||
                        form.stops.length < 2 ||
                        saved.status === "published"
                      }
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    {vi
                      ? "Tôi đã kiểm tra tuyến đi bộ, tọa độ và nội dung các điểm dừng."
                      : "I reviewed the walking route, coordinates and stop content."}
                  </label>
                  {dirty && (
                    <p className="tour-hint">
                      {vi
                        ? "Lưu bản nháp trước khi công bố hoặc ẩn tuyến."
                        : "Save your draft before publishing or hiding the tour."}
                    </p>
                  )}
                  {!dirty && saved.status === "published" && (
                    <p className="tour-hint">
                      {vi
                        ? "Để phát hành phiên bản mới, lưu bản nháp tuyến rồi kiểm tra và công bố lại."
                        : "To issue a new version, save a tour draft, review it and publish again."}
                    </p>
                  )}
                  <div className="tour-save-actions">
                    <button
                      className="button primary"
                      type="button"
                      disabled={
                        busy ||
                        dirty ||
                        !confirmed ||
                        form.stops.length < 2 ||
                        saved.status === "published"
                      }
                      onClick={() => void act("publish")}
                    >
                      {vi ? "Công bố tuyến" : "Publish tour"}
                    </button>
                    {saved.has_published && (
                      <button
                        className="button danger"
                        type="button"
                        disabled={busy || dirty}
                        onClick={() => setArchiveOpen(true)}
                      >
                        {vi ? "Ẩn tuyến" : "Hide tour"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          ) : (
            <section className="panel">
              <Empty
                title={vi ? "Chọn một tuyến tham quan" : "Choose a tour"}
                description={
                  vi
                    ? "Mở một tuyến để xem thứ tự điểm dừng hoặc tạo tuyến mới."
                    : "Open a tour to see its stops, or create a new tour."
                }
              />
            </section>
          )}
        </div>
      )}
      {archiveOpen && saved && (
        <Dialog
          title={vi ? "Ẩn tuyến tham quan?" : "Hide this tour?"}
          locale={locale}
          onClose={() => {
            if (!busy) setArchiveOpen(false);
          }}
        >
          <p>
            {vi
              ? `Du khách sẽ không thể mở tuyến “${saved.name}”. Nội dung nháp và lịch sử vẫn được giữ.`
              : `Visitors will no longer be able to open “${saved.name}”. Its draft and history are retained.`}
          </p>
          <div className="dialog-actions">
            <button
              className="button secondary"
              type="button"
              disabled={busy}
              onClick={() => setArchiveOpen(false)}
            >
              {vi ? "Hủy" : "Cancel"}
            </button>
            <button
              className="button danger"
              type="button"
              disabled={busy}
              onClick={() => void act("archive")}
            >
              {busy
                ? vi
                  ? "Đang xử lý…"
                  : "Working…"
                : vi
                  ? "Xác nhận ẩn tuyến"
                  : "Confirm hide tour"}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
