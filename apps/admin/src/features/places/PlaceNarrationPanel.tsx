import { SpeechPlayer } from "@quan1/api-client";
import { NarrationTranslations } from "../narration/NarrationTranslations";
import { reviewLabel, sourceEdited } from "../narration/narration-review";
import type { EditorState } from "./usePlaceEditor";
export function PlaceNarrationPanel({
  accept,
  administrator,
  busy,
  dirty,
  enabledLanguages,
  form,
  generateFailed,
  generateTarget,
  lang,
  languageCodes,
  languageName,
  languages,
  locale,
  locked,
  narrationReviews,
  saveAndGenerate,
  saved,
  setBusy,
  setGenerateTarget,
  setLang,
  setProposalDirty,
  setSourceVerified,
  sourceVerified,
  step,
  syncReviews,
  t,
  translation,
  updateTranslation,
  vi,
}: Pick<
  EditorState,
  | "accept"
  | "administrator"
  | "busy"
  | "dirty"
  | "enabledLanguages"
  | "form"
  | "generateFailed"
  | "generateTarget"
  | "lang"
  | "languageCodes"
  | "languageName"
  | "languages"
  | "locale"
  | "locked"
  | "narrationReviews"
  | "saveAndGenerate"
  | "saved"
  | "setBusy"
  | "setGenerateTarget"
  | "setLang"
  | "setProposalDirty"
  | "setSourceVerified"
  | "sourceVerified"
  | "step"
  | "syncReviews"
  | "t"
  | "translation"
  | "updateTranslation"
  | "vi"
>) {
  return (
    <section
      hidden={step !== 1}
      id="editor-panel-1"
      role="tabpanel"
      aria-labelledby="editor-tab-1"
    >
      <p className="language-review-legend">
        {vi
          ? "✓ Admin đã duyệt nội dung hiện tại · ○ Có nội dung chưa duyệt · * Ngôn ngữ bắt buộc"
          : "✓ Current content approved by an administrator · ○ Content awaiting review · * Required language"}
      </p>
      <div className="narration-workspace">
        <div
          className="language-tabs"
          role="tablist"
          aria-label={t.language}
          aria-orientation="vertical"
        >
          {languageCodes.map((code, index) => (
            <button
              key={code}
              id={`language-tab-${code}`}
              role="tab"
              aria-selected={lang === code}
              aria-controls="narration-panel"
              tabIndex={lang === code ? 0 : -1}
              title={reviewLabel(narrationReviews[code], vi)}
              className={lang === code ? "active" : ""}
              onKeyDown={(event) => {
                if (
                  ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
                ) {
                  event.preventDefault();
                  const target =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? languageCodes.length - 1
                        : (index +
                            (event.key === "ArrowDown"
                              ? 1
                              : languageCodes.length - 1)) %
                          languageCodes.length;
                  setLang(languageCodes[target]);
                  document
                    .getElementById(`language-tab-${languageCodes[target]}`)
                    ?.focus();
                }
              }}
              onClick={() => setLang(code)}
            >
              <span className="lang-flag">{code.toUpperCase()}</span>
              {languageName(code)}
              {languages.find((l) => l.code === code)?.required ? " *" : ""}
              <span className="language-review-symbol" aria-hidden="true">
                {narrationReviews[code]?.state === "approved"
                  ? "✓"
                  : narrationReviews[code]?.state === "pending"
                    ? "○"
                    : ""}
              </span>
              <span className="sr-only">
                {reviewLabel(narrationReviews[code], vi)}
              </span>
            </button>
          ))}
        </div>
        <div
          className="narration-active"
          id="narration-panel"
          role="tabpanel"
          aria-labelledby={`language-tab-${lang}`}
        >
          <h2>{languageName(lang)}</h2>
          <p className="narration-review-status">
            {reviewLabel(narrationReviews[lang], vi)}
          </p>
          {lang !== "vi" &&
            (sourceEdited(form, saved) ||
              saved.narration_meta?.[lang]?.stale) && (
              <p className="notice warning">
                {vi
                  ? "Nguồn đã thay đổi. Kiểm tra lại bản dịch này trước khi duyệt; nội dung được giữ nguyên."
                  : "The source changed. Recheck this translation before approval; existing text is preserved."}
              </p>
            )}
          {lang === "vi" && (
            <p className="notice info compact">
              {vi
                ? "Bài nguồn tiếng Việt — AI dùng bản đã lưu để tạo bản dịch. Thay đổi nguồn sẽ đánh dấu các bản dịch liên quan cần kiểm tra lại; nội dung cũ được giữ."
                : "Vietnamese source — AI translates the saved version. Source changes mark affected translations for review and preserve existing text."}
            </p>
          )}
          <fieldset disabled={busy || locked}>
            <label className="field-label">
              {vi ? "Tiêu đề thuyết minh" : "Narration title"}
              <input
                id="narration-title"
                className="input"
                value={translation(lang).title}
                lang={lang}
                dir={languages.find((l) => l.code === lang)?.direction}
                maxLength={180}
                onChange={(e) => updateTranslation("title", e.target.value)}
              />
            </label>
            <label className="field-label">
              {vi ? "Bài thuyết minh" : "Narration text"}
              <textarea
                id="narration-text"
                aria-label={vi ? "Bài thuyết minh" : "Narration text"}
                className="input narration-input"
                value={translation(lang).text}
                lang={lang}
                dir={languages.find((l) => l.code === lang)?.direction}
                maxLength={30000}
                onChange={(e) => updateTranslation("text", e.target.value)}
              />
            </label>
          </fieldset>
          <p className="field-hint">
            {translation(lang).text.length.toLocaleString(locale)}{" "}
            {vi ? "ký tự" : "characters"}
          </p>
          <SpeechPlayer
            key={lang}
            text={translation(lang).text}
            speechLocale={
              languages.find((l) => l.code === lang)?.speech_locale ?? lang
            }
            uiLocale={locale}
          />
          {administrator && saved.id && (
            <NarrationTranslations
              poi={saved}
              languages={languages}
              activeLocale={lang}
              onDraftChange={setProposalDirty}
              onBusy={setBusy}
              vi={vi}
              disabled={dirty || busy}
              onApplied={accept}
              reviews={narrationReviews}
              onReviewChange={syncReviews}
            />
          )}
          {administrator && (!saved.id || generateFailed) && (
            <div className="save-generate">
              <p>
                {vi
                  ? "Lưu nguồn trước khi tạo một ngôn ngữ bằng hàng đợi AI hiện có."
                  : "Save the source before generating one language through the existing AI queue."}
              </p>
              <label className="field-label">
                {vi ? "Ngôn ngữ cần tạo" : "Target language"}
                <select
                  className="input"
                  value={generateTarget}
                  onChange={(e) => setGenerateTarget(e.target.value)}
                >
                  {enabledLanguages
                    .filter(
                      (l) =>
                        l.code !== "vi" &&
                        !translation(l.code).text &&
                        !translation(l.code).title,
                    )
                    .map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.native_name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="review-confirmation">
                <input
                  type="checkbox"
                  checked={sourceVerified}
                  onChange={(e) => setSourceVerified(e.target.checked)}
                />
                {vi
                  ? "Tôi đã kiểm tra nguồn tiếng Việt."
                  : "I have verified the Vietnamese source."}
              </label>
              <button
                className="button secondary"
                disabled={
                  busy ||
                  !sourceVerified ||
                  !translation("vi").text.trim() ||
                  !enabledLanguages.some((l) => l.code === generateTarget) ||
                  Boolean(
                    translation(generateTarget).text ||
                    translation(generateTarget).title,
                  )
                }
                onClick={saveAndGenerate}
              >
                {generateFailed
                  ? vi
                    ? "Thử tạo tác vụ AI lại"
                    : "Retry AI job"
                  : vi
                    ? "Lưu nháp và tạo thuyết minh"
                    : "Save draft and generate narration"}
              </button>
            </div>
          )}
          {locked && (
            <p>
              {vi
                ? "Bạn có quyền xem; cần quản trị viên để sửa, tạo AI và duyệt nội dung."
                : "You have read access. An administrator is required to edit, generate or approve content."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
