import { uiMessage } from "@quan1/api-client";
import { Dialog } from "../../shared/components";
import type { EditorState } from "./usePlaceEditor";
export function PlaceActionDialog({
  action,
  busy,
  confirm,
  error,
  locale,
  note,
  setConfirm,
  setNote,
  t,
  vi,
}: Pick<
  EditorState,
  | "action"
  | "busy"
  | "confirm"
  | "error"
  | "locale"
  | "note"
  | "setConfirm"
  | "setNote"
  | "t"
  | "vi"
>) {
  return (
    confirm && (
      <Dialog
        locale={locale}
        title={
          confirm === "reject"
            ? vi
              ? "Yêu cầu chỉnh sửa"
              : "Request changes"
            : vi
              ? "Ẩn địa điểm"
              : "Hide place"
        }
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
      >
        <div className="dialog-content">
          <p>
            {confirm === "archive"
              ? vi
                ? "Địa điểm sẽ được ẩn khỏi trang du khách. Bạn vẫn có thể xem lịch sử và mở lại bản nháp."
                : "This place will be hidden from visitors. History remains available and you can reopen it as a draft."
              : vi
                ? "Ghi rõ nội dung cần sửa để biên tập viên dễ dàng thực hiện."
                : "Explain what needs changing so the editor can act on your feedback."}
          </p>
          {confirm === "reject" && (
            <label className="field-label">
              {vi ? "Lý do cần chỉnh sửa" : "What needs changing"}
              <textarea
                className="input"
                maxLength={2000}
                autoFocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
              />
            </label>
          )}
          {error && (
            <div className="notice error" role="alert">
              {uiMessage(error, vi ? "vi" : "en")}
            </div>
          )}
          <div className="dialog-actions">
            <button
              className="button secondary"
              onClick={() => setConfirm(null)}
              disabled={busy}
            >
              {t.cancel}
            </button>
            <button
              className={`button ${confirm === "archive" ? "danger" : "primary"}`}
              disabled={busy || (confirm === "reject" && !note.trim())}
              onClick={() => action(confirm)}
            >
              {busy
                ? t.saving
                : confirm === "reject"
                  ? vi
                    ? "Gửi yêu cầu"
                    : "Send feedback"
                  : vi
                    ? "Ẩn địa điểm"
                    : "Hide place"}
            </button>
          </div>
        </div>
      </Dialog>
    )
  );
}
