import { SourceAttribution, uiMessage } from "@quan1/api-client";
import { Eye, FileCheck2, History, RotateCcw, ShieldCheck } from "lucide-react";
import { Loading } from "../../shared/components";
import { reviewLabel } from "../narration/narration-review";
import { Checklist } from "./EditorHelpers";
import type { EditorState } from "./usePlaceEditor";
export function PlacePublicationPanel({
  action,
  actionNames,
  administrator,
  basicReady,
  busy,
  categoryReady,
  checklistLanguages,
  confirmedReview,
  dirty,
  focusField,
  form,
  history,
  historyError,
  languageName,
  locationReady,
  narrationReviews,
  ready,
  saved,
  setConfirm,
  setConfirmedReview,
  setPreview,
  step,
  t,
  translation,
  vi,
}: Pick<
  EditorState,
  | "action"
  | "actionNames"
  | "administrator"
  | "basicReady"
  | "busy"
  | "categoryReady"
  | "checklistLanguages"
  | "confirmedReview"
  | "dirty"
  | "focusField"
  | "form"
  | "history"
  | "historyError"
  | "languageName"
  | "locationReady"
  | "narrationReviews"
  | "ready"
  | "saved"
  | "setConfirm"
  | "setConfirmedReview"
  | "setPreview"
  | "step"
  | "t"
  | "translation"
  | "vi"
>) {
  return (
    <section
      hidden={step !== 2}
      id="editor-panel-2"
      role="tabpanel"
      aria-labelledby="editor-tab-2"
      className="editor-fields publication-panel"
    >
      <div className={`readiness ${ready ? "is-ready" : ""}`}>
        <FileCheck2 size={28} />
        <div>
          <h2>
            {vi
              ? "Kiểm tra bản nháp trước khi công bố"
              : "Review the draft before publishing"}
          </h2>
          <p>
            {vi
              ? "Lưu nháp, duyệt nội dung và công bố là ba thao tác riêng. Du khách tiếp tục thấy bản đã công bố cho đến khi công bố lại."
              : "Saving, approval and publication are separate actions. Visitors keep seeing the previous public version until you publish again."}
          </p>
        </div>
      </div>
      <Checklist
        ok={basicReady}
        label={
          vi
            ? "Tên, danh mục và địa chỉ (bắt buộc)"
            : "Name, category and address (required)"
        }
        vi={vi}
        onFix={() =>
          focusField(
            0,
            !form.name.trim()
              ? "place-name"
              : !categoryReady
                ? "place-category"
                : "place-address",
          )
        }
      />
      <Checklist
        ok={locationReady}
        label={
          vi
            ? "Tọa độ và bán kính hợp lệ khi dùng tự thuyết minh"
            : "Valid coordinates and radius for automatic narration"
        }
        vi={vi}
        onFix={() => focusField(0, "place-location")}
      />
      <p className="field-hint">
        {vi
          ? "Ảnh được khuyến nghị, không bắt buộc để công bố."
          : "A cover image is recommended and is not required for publication."}{" "}
        <button
          className="text-button"
          onClick={() => focusField(0, "place-name")}
        >
          {vi ? "Xem thông tin" : "View details"}
        </button>
      </p>
      {checklistLanguages.map(({ code, required }) => (
        <div className="checklist-language" key={code}>
          <h3>
            {languageName(code)}{" "}
            {required
              ? "*"
              : vi
                ? "(đã có nội dung tùy chọn)"
                : "(optional content entered)"}
          </h3>
          <Checklist
            ok={Boolean(
              translation(code).title.trim() && translation(code).text.trim(),
            )}
            label={
              vi
                ? "Tiêu đề và bài thuyết minh đầy đủ"
                : "Complete title and narration"
            }
            vi={vi}
            onFix={() =>
              focusField(
                1,
                !translation(code).title.trim()
                  ? "narration-title"
                  : "narration-text",
                code,
              )
            }
          />
          <p>
            {reviewLabel(narrationReviews[code], vi)}{" "}
            <button
              className="text-button"
              onClick={() => focusField(1, "narration-text", code)}
            >
              {vi ? "Kiểm tra nội dung" : "Review content"}
            </button>
          </p>
        </div>
      ))}
      {form.source && <SourceAttribution source={form.source} vi={vi} />}
      <div className="publication-actions">
        {saved.has_published && saved.status !== "archived" && (
          <a
            className="button secondary"
            href={`${location.port === "5173" ? "http://127.0.0.1:5174/" : "/"}?poi=${encodeURIComponent(saved.id)}`}
            target="_blank"
            rel="noreferrer"
          >
            {vi ? "Mở bản đang công khai" : "Open current public version"}
          </a>
        )}
        <button className="button secondary" onClick={() => setPreview(true)}>
          <Eye size={17} />
          {vi ? "Xem trước bản nháp" : "Preview draft"}
        </button>
        {administrator && (saved.status === "draft" || !saved.id || dirty) && (
          <button
            className="button secondary"
            disabled={busy || !ready}
            onClick={() => action("submit")}
          >
            {dirty || !saved.id
              ? vi
                ? "Lưu và gửi duyệt"
                : "Save and submit for review"
              : vi
                ? "Gửi duyệt"
                : "Submit for review"}
          </button>
        )}
        {administrator && saved.status === "in_review" && !dirty && (
          <>
            <label className="review-confirmation">
              <input
                type="checkbox"
                checked={confirmedReview}
                onChange={(e) => setConfirmedReview(e.target.checked)}
              />
              {vi
                ? "Tôi đã kiểm tra thông tin, nguồn, vị trí và các bài thuyết minh của phiên bản này."
                : "I have checked this revision’s details, sources, location and narrations."}
            </label>
            <button
              className="button primary"
              disabled={busy || !ready || !confirmedReview}
              onClick={() => action("approve")}
            >
              <ShieldCheck size={17} />
              {vi ? "Duyệt nội dung" : "Approve content"}
            </button>
          </>
        )}
        {administrator &&
          ["in_review", "approved"].includes(saved.status) &&
          !dirty && (
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => setConfirm("reject")}
            >
              {vi ? "Yêu cầu chỉnh sửa" : "Request changes"}
            </button>
          )}
        {administrator && (
          <button
            className="button primary"
            disabled={busy || dirty || !ready || saved.status !== "approved"}
            onClick={() => action("publish")}
          >
            {vi ? "Công bố" : "Publish"}
          </button>
        )}
        {administrator && saved.id && saved.status !== "archived" && (
          <button
            className="button secondary"
            disabled={busy || dirty}
            onClick={() => setConfirm("archive")}
          >
            {vi ? "Ẩn địa điểm" : "Hide place"}
          </button>
        )}
        {administrator && saved.status === "archived" && (
          <button
            className="button secondary"
            disabled={busy || dirty}
            onClick={() => action("restore")}
          >
            {vi ? "Mở lại thành bản nháp" : "Reopen as draft"}
          </button>
        )}
      </div>
      {(dirty || saved.status !== "approved") && (
        <p className="field-hint">
          {vi
            ? "Cần lưu phiên bản hiện tại, gửi duyệt và xác nhận duyệt trước khi công bố."
            : "Save the current revision, submit it and confirm approval before publishing."}
        </p>
      )}
      {administrator && saved.id && (
        <details className="history-details">
          <summary>{vi ? "Thống kê địa điểm" : "Place statistics"}</summary>
          <p>
            {vi ? "Lượt xem" : "Views"}: {saved.view_count ?? 0} ·{" "}
            {vi ? "Lượt bắt đầu nghe" : "Listening starts"}:{" "}
            {saved.listen_count ?? 0}
          </p>
        </details>
      )}
      {saved.id && (
        <details className="history-details">
          <summary>
            <History size={17} />
            {vi
              ? "Lịch sử & phiên bản phát hành"
              : "History & published versions"}
          </summary>
          {historyError ? (
            <div className="notice error" role="alert">
              {uiMessage(historyError, vi ? "vi" : "en")}
            </div>
          ) : !history ? (
            <Loading text={t.loading} />
          ) : (
            <>
              <div className="timeline">
                {history.events.map((event) => (
                  <div key={event.id}>
                    <i />
                    <div>
                      <strong>
                        {actionNames[event.action] ?? event.action}
                      </strong>
                      <p>
                        {event.actor} ·{" "}
                        {new Date(event.created_at).toLocaleString(
                          vi ? "vi-VN" : "en-GB",
                          { timeZone: "Asia/Bangkok" },
                        )}
                      </p>
                      {event.detail &&
                        !event.detail.startsWith("audio:") &&
                        !event.detail.startsWith("image:") && (
                          <small>{event.detail}</small>
                        )}
                    </div>
                  </div>
                ))}
              </div>
              {history.releases.map((release) => (
                <div className="release-row" key={release.id}>
                  <span>
                    {vi ? "Phiên bản" : "Version"} {release.revision}
                    <small>
                      {new Date(release.created_at).toLocaleDateString(
                        vi ? "vi-VN" : "en-GB",
                        {
                          timeZone: "Asia/Bangkok",
                        },
                      )}
                    </small>
                  </span>
                  <button
                    className="button secondary small"
                    disabled={
                      busy ||
                      !administrator ||
                      !["draft", "published", "archived"].includes(saved.status)
                    }
                    onClick={() => action("restore", release.id)}
                  >
                    <RotateCcw size={13} />
                    {vi ? "Tạo nháp từ bản này" : "Restore as draft"}
                  </button>
                </div>
              ))}
            </>
          )}
        </details>
      )}
    </section>
  );
}
