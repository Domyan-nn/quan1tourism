import { useEffect, useState } from "react";
import {
  Activity,
  CheckCheck,
  Database,
  Flag,
  RefreshCw,
  Route,
  Server,
  VolumeX,
} from "lucide-react";
import { api, uiMessage } from "@quan1/api-client";
import type { JourneyStatistics, OperationsStatus } from "@quan1/contracts";
import { Loading } from "../../shared/components";
import type { UiLocale } from "../../shared/i18n";

function useAdminData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void api<T>(path, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((issue) => {
        if (!controller.signal.aborted) setError(issue.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, refresh]);
  return {
    data,
    error,
    loading,
    reload: () => setRefresh((value) => value + 1),
  };
}

function RefreshButton({
  vi,
  loading,
  onClick,
}: {
  vi: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className="button secondary small"
      disabled={loading}
      onClick={onClick}
    >
      <RefreshCw size={16} />
      {vi ? "Làm mới" : "Refresh"}
    </button>
  );
}

export function JourneyInsights({ locale }: { locale: UiLocale }) {
  const vi = locale === "vi";
  const number = new Intl.NumberFormat(vi ? "vi-VN" : "en-GB");
  const percent = new Intl.NumberFormat(vi ? "vi-VN" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const { data, error, loading, reload } =
    useAdminData<JourneyStatistics>("/admin/journeys");
  const rate = (value: number | null) =>
    value === null ? "—" : percent.format(value);
  return (
    <section
      className="panel site-statistics"
      aria-labelledby="journey-statistics-title"
    >
      <div className="panel-heading">
        <div>
          <h2 id="journey-statistics-title">
            {vi ? "Hiệu quả tuyến tham quan" : "Tour journeys"}
          </h2>
          <p className="muted">
            {vi
              ? `Chỉ tính thao tác du khách thực hiện: bắt đầu, bấm hoàn thành điểm dừng, hoàn thành tuyến và lỗi phát giọng đọc. Lượt tham quan được tính theo thời điểm bắt đầu trong ${data?.window_days ?? 30} ngày qua; thao tác ngoại tuyến được ghi khi có mạng trở lại. Tài khoản quản trị không được tính.`
              : `Counts explicit visitor actions only: starting, marking stops complete, finishing and failed narration playback. Runs are grouped by start time in the last ${data?.window_days ?? 30} days; offline actions arrive when the device reconnects. Staff accounts are excluded.`}
          </p>
        </div>
        <RefreshButton vi={vi} loading={loading} onClick={reload} />
      </div>
      {loading ? (
        <Loading
          text={vi ? "Đang tải số liệu tuyến…" : "Loading tour figures…"}
        />
      ) : error ? (
        <p className="notice error" role="alert">
          {uiMessage(error, locale)}
        </p>
      ) : (
        data && (
          <>
            <div className="stats">
              {[
                {
                  label: vi ? "Lượt bắt đầu" : "Runs started",
                  value: number.format(data.started),
                  icon: Route,
                  color: "green",
                },
                {
                  label: vi ? "Hoàn thành tuyến" : "Runs completed",
                  value: number.format(data.completed),
                  icon: Flag,
                  color: "blue",
                },
                {
                  label: vi ? "Tỷ lệ hoàn thành" : "Completion rate",
                  value: rate(data.completion_rate),
                  icon: CheckCheck,
                  color: "purple",
                },
                {
                  label: vi
                    ? "Điểm dừng lỗi giọng đọc"
                    : "Stops with playback errors",
                  value: number.format(data.stops_with_playback_error),
                  icon: VolumeX,
                  color: "orange",
                },
              ].map(({ label, value, icon: Icon, color }) => (
                <div className="stat-card" key={label}>
                  <div className="stat-top">
                    <span>{label}</span>
                    <span className={`stat-icon ${color}`}>
                      <Icon size={18} />
                    </span>
                  </div>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            {data.tours.length === 0 ? (
              <p className="muted">
                {vi
                  ? "Chưa có lượt tham quan nào được ghi nhận trong khoảng thời gian này."
                  : "No tour runs have been recorded in this period."}
              </p>
            ) : (
              // Scrollable on narrow screens without focusable cells, so keyboard users need a stop.
              <div
                className="table-scroll"
                role="region"
                tabIndex={0}
                aria-label={vi ? "Số liệu theo tuyến" : "Figures per tour"}
              >
                <table className="journey-table">
                  <caption className="sr-only">
                    {vi ? "Số liệu theo tuyến" : "Figures per tour"}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">{vi ? "TUYẾN" : "TOUR"}</th>
                      <th scope="col">{vi ? "BẮT ĐẦU" : "STARTED"}</th>
                      <th scope="col">{vi ? "HOÀN THÀNH" : "COMPLETED"}</th>
                      <th scope="col">{vi ? "TỶ LỆ" : "RATE"}</th>
                      <th scope="col">
                        {vi ? "ĐIỂM DỪNG ĐÃ XONG" : "STOPS DONE"}
                      </th>
                      <th scope="col">
                        {vi ? "LỖI GIỌNG ĐỌC" : "PLAYBACK ERRORS"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tours.map((tour) => (
                      <tr key={tour.tour_id}>
                        <td>{tour.name || tour.tour_id}</td>
                        <td>{number.format(tour.started)}</td>
                        <td>{number.format(tour.completed)}</td>
                        <td>{rate(tour.completion_rate)}</td>
                        <td>{number.format(tour.stops_completed)}</td>
                        <td>{number.format(tour.stops_with_playback_error)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )
      )}
    </section>
  );
}

export function OperationsInsights({ locale }: { locale: UiLocale }) {
  const vi = locale === "vi";
  const number = new Intl.NumberFormat(vi ? "vi-VN" : "en-GB");
  const time = new Intl.DateTimeFormat(vi ? "vi-VN" : "en-GB", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const { data, error, loading, reload } =
    useAdminData<OperationsStatus>("/admin/operations");
  const jobs = data?.ai_jobs ?? {};
  const workerSeen = data?.worker_last_seen
    ? time.format(new Date(data.worker_last_seen))
    : vi
      ? "Chưa ghi nhận"
      : "Never";
  return (
    <section
      className="panel site-statistics"
      aria-labelledby="operations-title"
    >
      <div className="panel-heading">
        <div>
          <h2 id="operations-title">
            {vi ? "Tình trạng vận hành" : "Operations"}
          </h2>
          <p className="muted">
            {vi
              ? "Kiểm tra cơ sở dữ liệu và hàng đợi AI tại thời điểm tải. Mỗi yêu cầu API có mã X-Request-ID trong log để đối chiếu lỗi."
              : "Database and AI queue checks at load time. Every API response carries an X-Request-ID that also appears in the logs."}
          </p>
        </div>
        <RefreshButton vi={vi} loading={loading} onClick={reload} />
      </div>
      {loading ? (
        <Loading text={vi ? "Đang kiểm tra…" : "Checking…"} />
      ) : error ? (
        <p className="notice error" role="alert">
          {uiMessage(error, locale)}
        </p>
      ) : (
        data && (
          <>
            {!data.schema_ready && (
              <p className="notice error" role="alert">
                {vi
                  ? `Phiên bản cơ sở dữ liệu ${data.schema_revision ?? "?"} chưa khớp với ứng dụng. Cần chạy migration trước khi phát hành.`
                  : `Database revision ${data.schema_revision ?? "?"} does not match this application. Run migrations before release.`}
              </p>
            )}
            <div className="stats">
              {[
                {
                  label: vi ? "Phản hồi cơ sở dữ liệu" : "Database probe",
                  value: `${number.format(data.db_probe_ms)} ms`,
                  icon: Database,
                  color: "green",
                },
                {
                  label: vi ? "Yêu cầu AI đang chờ" : "Queued AI jobs",
                  value: number.format(jobs.queued ?? 0),
                  icon: Activity,
                  color: "blue",
                },
                {
                  label: vi ? "Chờ lâu nhất" : "Oldest queued",
                  value: `${number.format(data.oldest_queued_seconds)} s`,
                  icon: Activity,
                  color: "purple",
                },
                {
                  label: vi ? "Lượt xử lý quá hạn" : "Expired leases",
                  value: number.format(data.expired_leases),
                  icon: Server,
                  color: "orange",
                },
              ].map(({ label, value, icon: Icon, color }) => (
                <div className="stat-card" key={label}>
                  <div className="stat-top">
                    <span>{label}</span>
                    <span className={`stat-icon ${color}`}>
                      <Icon size={18} />
                    </span>
                  </div>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <p className="visit-engagement">
              {vi ? "Máy AI hoạt động gần nhất" : "AI worker last seen"}:{" "}
              <strong>{workerSeen}</strong>
              <span aria-hidden="true"> · </span>
              {vi ? "Đang xử lý" : "Running"}:{" "}
              <strong>{number.format(jobs.running ?? 0)}</strong>
              <span aria-hidden="true"> · </span>
              {vi ? "Thất bại" : "Failed"}:{" "}
              <strong>{number.format(jobs.failed ?? 0)}</strong>
              <span aria-hidden="true"> · </span>
              {vi ? "Phiên bản CSDL" : "Schema"}:{" "}
              <strong>{data.schema_revision ?? "?"}</strong>
            </p>
          </>
        )
      )}
    </section>
  );
}
