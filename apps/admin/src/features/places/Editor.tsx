import { uiMessage } from "@quan1/api-client";
import { ArrowLeft, Check, CircleAlert, FileCheck2, Save } from "lucide-react";
import { Badge } from "../../shared/components";
import { GlobeIcon, SparkleIcon } from "./EditorHelpers";
import { PlaceActionDialog } from "./PlaceActionDialog";
import { PlaceDetailsPanel } from "./PlaceDetailsPanel";
import { PlaceNarrationPanel } from "./PlaceNarrationPanel";
import { PlacePreviewDialog } from "./PlacePreviewDialog";
import { PlacePublicationPanel } from "./PlacePublicationPanel";
import type { EditorProps } from "./usePlaceEditor";
import { usePlaceEditor } from "./usePlaceEditor";
export function Editor(props: EditorProps) {
  const {
    accept,
    action,
    actionNames,
    administrator,
    attempted,
    basicReady,
    busy,
    categories,
    categoryReady,
    checklistLanguages,
    close,
    confirm,
    confirmedReview,
    conflict,
    dirty,
    duplicates,
    enabledLanguages,
    error,
    feedback,
    fileRef,
    focusField,
    form,
    generateFailed,
    generateTarget,
    history,
    historyError,
    imagePreview,
    importPreview,
    importing,
    lang,
    languageCodes,
    languageName,
    languages,
    locale,
    locationReady,
    locked,
    method,
    narrationReady,
    narrationReviews,
    note,
    preview,
    ready,
    save,
    saveAndGenerate,
    saveState,
    saved,
    setBusy,
    setConfirm,
    setConfirmedReview,
    setFeedback,
    setForm,
    setGenerateTarget,
    setImportPreview,
    setImporting,
    setLang,
    setMethod,
    setNote,
    setPreview,
    setProposalDirty,
    setSourceVerified,
    setStep,
    sourceVerified,
    step,
    steps,
    syncReviews,
    t,
    translation,
    update,
    updateTranslation,
    upload,
    vi,
  } = usePlaceEditor(props);
  return (
    <div className="editor-page">
      <header className="editor-page-header">
        <button className="button secondary" onClick={close} disabled={busy}>
          <ArrowLeft size={17} />
          {vi ? "Quay lại danh sách" : "Back to list"}
        </button>
        <div>
          <h1>{saved.id ? form.name : t.add}</h1>
          <div className="editor-page-meta">
            <Badge status={saved.status} t={t} />
            <span>
              {saved.id
                ? `${vi ? "Bản biên tập" : "Editorial revision"} ${saved.revision}`
                : vi
                  ? "Bản mới chưa lưu"
                  : "Unsaved new place"}
            </span>
          </div>
        </div>
        <span className="save-state" role="status">
          {saveState}
        </span>
      </header>
      <nav
        className="editor-page-tabs"
        role="tablist"
        aria-label={vi ? "Biên tập địa điểm" : "Place editor"}
      >
        {steps.map(({ icon: Icon, title }, i) => (
          <button
            key={i}
            id={`editor-tab-${i}`}
            role="tab"
            aria-selected={step === i}
            aria-controls={`editor-panel-${i}`}
            tabIndex={step === i ? 0 : -1}
            onKeyDown={(event) => {
              if (
                ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              ) {
                event.preventDefault();
                const target =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? 2
                      : (step + (event.key === "ArrowRight" ? 1 : 2)) % 3;
                setStep(target);
                document.getElementById(`editor-tab-${target}`)?.focus();
              }
            }}
            onClick={() => setStep(i)}
          >
            <Icon size={18} />
            {title}
            {((i === 0 && (!basicReady || !locationReady)) ||
              (i === 1 && !narrationReady) ||
              (i === 2 && !ready)) && (
              <span aria-label={vi ? "Thiếu thông tin" : "Missing information"}>
                !
              </span>
            )}
          </button>
        ))}
      </nav>
      <div className="editor-main">
        <div className="editor-body">
          {saved.is_demo && (
            <div className="notice info compact">
              <SparkleIcon />
              <span>{t.demoDesc}</span>
            </div>
          )}
          <div className="notice info compact" role="status">
            <FileCheck2 size={18} />
            <span>
              {dirty
                ? vi
                  ? "Đang sửa thay đổi chưa lưu."
                  : "Editing unsaved changes."
                : vi
                  ? `Đang xem bản đã lưu · phiên bản ${saved.revision}.`
                  : `Viewing saved content · revision ${saved.revision}.`}{" "}
              {saved.has_published
                ? vi
                  ? "Du khách đang xem phiên bản đã công bố gần nhất."
                  : "Visitors see the most recently published version."
                : vi
                  ? "Chưa có bản công khai. Lưu nháp, gửi duyệt và công bố tại tab cuối."
                  : "No public version exists. Save a draft, submit for review and publish in the final tab."}
            </span>
          </div>
          {saved.has_published && (saved.status !== "published" || dirty) && (
            <div className="notice info compact">
              <GlobeIcon />
              <span>
                {vi
                  ? "Du khách tiếp tục xem bản đã xuất bản. Thay đổi mới chỉ xuất hiện sau khi được duyệt và xuất bản lại."
                  : "Visitors keep seeing the published version until these changes are approved and published."}
              </span>
            </div>
          )}
          {saved.note && (
            <div className="notice warning">
              <CircleAlert size={18} />
              <div>
                <strong>
                  {vi ? "Ghi chú từ người duyệt" : "Reviewer feedback"}
                </strong>
                <p>{saved.note}</p>
              </div>
            </div>
          )}
          {duplicates.length > 0 && (
            <div className="notice error" role="alert">
              <strong>
                {vi ? "Địa điểm đã tồn tại" : "Place already exists"}
              </strong>
              {duplicates.map((item) => (
                <p key={item.id}>
                  {item.name} · {item.address}
                </p>
              ))}
              <p>
                {vi
                  ? "Đóng biểu mẫu và mở địa điểm hiện có để kiểm tra, chỉnh sửa."
                  : "Close this form and open the existing place to review or edit it."}
              </p>
            </div>
          )}
          {error && (
            <div className="notice error" role="alert">
              <CircleAlert size={18} />
              <span>
                {uiMessage(error, vi ? "vi" : "en")}
                {conflict && saved.id && (
                  <a
                    className="text-button"
                    href={`#places/${encodeURIComponent(saved.id)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {vi
                      ? "Mở bản đã lưu trong tab mới để đối chiếu"
                      : "Open the saved version in a new tab to compare"}
                  </a>
                )}
              </span>
            </div>
          )}
          {feedback && (
            <div className="notice success" role="status">
              <Check size={18} />
              <span>{uiMessage(feedback, vi ? "vi" : "en", "success")}</span>
            </div>
          )}
          <PlaceDetailsPanel
            attempted={attempted}
            busy={busy}
            categories={categories}
            categoryReady={categoryReady}
            fileRef={fileRef}
            form={form}
            imagePreview={imagePreview}
            importPreview={importPreview}
            importing={importing}
            languageName={languageName}
            languages={languages}
            locale={locale}
            locationReady={locationReady}
            locked={locked}
            method={method}
            saved={saved}
            setFeedback={setFeedback}
            setForm={setForm}
            setImportPreview={setImportPreview}
            setImporting={setImporting}
            setMethod={setMethod}
            step={step}
            update={update}
            upload={upload}
            vi={vi}
          />
          <PlaceNarrationPanel
            accept={accept}
            administrator={administrator}
            busy={busy}
            dirty={dirty}
            enabledLanguages={enabledLanguages}
            form={form}
            generateFailed={generateFailed}
            generateTarget={generateTarget}
            lang={lang}
            languageCodes={languageCodes}
            languageName={languageName}
            languages={languages}
            locale={locale}
            locked={locked}
            narrationReviews={narrationReviews}
            saveAndGenerate={saveAndGenerate}
            saved={saved}
            setBusy={setBusy}
            setGenerateTarget={setGenerateTarget}
            setLang={setLang}
            setProposalDirty={setProposalDirty}
            setSourceVerified={setSourceVerified}
            sourceVerified={sourceVerified}
            step={step}
            syncReviews={syncReviews}
            t={t}
            translation={translation}
            updateTranslation={updateTranslation}
            vi={vi}
          />
          <PlacePublicationPanel
            action={action}
            actionNames={actionNames}
            administrator={administrator}
            basicReady={basicReady}
            busy={busy}
            categoryReady={categoryReady}
            checklistLanguages={checklistLanguages}
            confirmedReview={confirmedReview}
            dirty={dirty}
            focusField={focusField}
            form={form}
            history={history}
            historyError={historyError}
            languageName={languageName}
            locationReady={locationReady}
            narrationReviews={narrationReviews}
            ready={ready}
            saved={saved}
            setConfirm={setConfirm}
            setConfirmedReview={setConfirmedReview}
            setPreview={setPreview}
            step={step}
            t={t}
            translation={translation}
            vi={vi}
          />
        </div>
        <footer className="editor-footer">
          <span className="save-state" role="status">
            {saveState}
          </span>
          <div>
            <button
              className="button secondary"
              disabled={busy}
              onClick={close}
            >
              {t.cancel}
            </button>
            {!locked && (
              <button
                className="button primary"
                disabled={busy || (!dirty && Boolean(saved.id))}
                onClick={() => save()}
              >
                <Save size={16} />
                {busy
                  ? t.saving
                  : saved.id
                    ? vi
                      ? "Lưu thay đổi"
                      : "Save changes"
                    : vi
                      ? "Lưu nháp"
                      : "Save draft"}
              </button>
            )}
            <button
              className="button secondary"
              onClick={() => {
                setStep(2);
                requestAnimationFrame(() =>
                  document.getElementById("editor-tab-2")?.focus(),
                );
              }}
            >
              {vi ? "Kiểm tra công bố" : "Check publication"}
            </button>
          </div>
        </footer>
      </div>
      <PlacePreviewDialog
        form={form}
        imagePreview={imagePreview}
        lang={lang}
        languageCodes={languageCodes}
        languageName={languageName}
        languages={languages}
        locale={locale}
        preview={preview}
        setLang={setLang}
        setPreview={setPreview}
        translation={translation}
        vi={vi}
      />
      <PlaceActionDialog
        action={action}
        busy={busy}
        confirm={confirm}
        error={error}
        locale={locale}
        note={note}
        setConfirm={setConfirm}
        setNote={setNote}
        t={t}
        vi={vi}
      />
    </div>
  );
}
