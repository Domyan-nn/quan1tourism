import { LocationEditor, SourceAttribution } from "@quan1/api-client";
import { getCategoryLabel } from "@quan1/contracts";
import { ImagePlus } from "lucide-react";
import { Cover } from "../../shared/components";
import { WikipediaImport } from "./WikipediaImport";
import type { EditorState } from "./usePlaceEditor";
export function PlaceDetailsPanel({
  attempted,
  busy,
  categories,
  categoryReady,
  fileRef,
  form,
  imagePreview,
  importPreview,
  importing,
  languageName,
  languages,
  locale,
  locationReady,
  locked,
  method,
  saved,
  setFeedback,
  setForm,
  setImportPreview,
  setImporting,
  setMethod,
  step,
  update,
  upload,
  vi,
}: Pick<
  EditorState,
  | "attempted"
  | "busy"
  | "categories"
  | "categoryReady"
  | "fileRef"
  | "form"
  | "imagePreview"
  | "importPreview"
  | "importing"
  | "languageName"
  | "languages"
  | "locale"
  | "locationReady"
  | "locked"
  | "method"
  | "saved"
  | "setFeedback"
  | "setForm"
  | "setImportPreview"
  | "setImporting"
  | "setMethod"
  | "step"
  | "update"
  | "upload"
  | "vi"
>) {
  return (
    <section
      hidden={step !== 0}
      id="editor-panel-0"
      role="tabpanel"
      aria-labelledby="editor-tab-0"
    >
      <fieldset disabled={busy || locked} className="editor-fields">
        {!saved.id && (
          <div className="creation-methods">
            <div
              className="creation-method-buttons"
              role="group"
              aria-label={vi ? "Cách thêm địa điểm" : "Creation method"}
            >
              <button
                className="button secondary"
                aria-pressed={method === "manual"}
                onClick={() => setMethod("manual")}
              >
                {vi ? "Nhập thủ công" : "Enter manually"}
              </button>
              <button
                className="button secondary"
                aria-pressed={method === "wikipedia"}
                onClick={() => setMethod("wikipedia")}
              >
                {vi ? "Tạo từ Wikipedia" : "Create from Wikipedia"}
              </button>
            </div>
            <p className="field-hint">
              {vi
                ? "Chỉ cần tên, danh mục và địa chỉ để lưu nháp. Ảnh, vị trí và thuyết minh có thể thêm sau. Bản chưa lưu và file ảnh không được khôi phục sau khi tải lại."
                : "Save a draft with a name, category and address. Add an image, location and narration later. Unsaved forms and image files cannot be restored after reloading."}
            </p>
            <div hidden={method !== "wikipedia"}>
              <WikipediaImport
                languages={languages}
                vi={vi}
                busy={importing}
                onBusy={setImporting}
                onApply={setImportPreview}
              />
              {importPreview && (
                <div className="wikipedia-review">
                  <h3>
                    {vi ? "Xem trước thông tin Wikipedia" : "Wikipedia preview"}
                  </h3>
                  <p>
                    <strong>{importPreview.draft.name}</strong> ·{" "}
                    {importPreview.draft.address ||
                      (vi ? "Chưa có địa chỉ" : "Address missing")}
                  </p>
                  <p>
                    {vi ? "Danh mục" : "Category"}:{" "}
                    {getCategoryLabel(
                      categories.find(
                        (c) => c.id === importPreview.draft.category_id,
                      ),
                      locale,
                    ) || (vi ? "Cần chọn danh mục" : "Choose a category")}
                  </p>
                  <p>
                    {vi ? "Tọa độ" : "Coordinates"}:{" "}
                    {importPreview.draft.latitude != null &&
                    importPreview.draft.longitude != null
                      ? `${importPreview.draft.latitude}, ${importPreview.draft.longitude}`
                      : vi
                        ? "Chưa có tọa độ"
                        : "No coordinates"}
                  </p>
                  <details>
                    <summary>
                      {vi ? "Bài AI sẽ áp dụng" : "AI narrations to apply"} (
                      {Object.keys(importPreview.draft.translations).length})
                    </summary>
                    {Object.entries(importPreview.draft.translations).map(
                      ([code, tr]) => (
                        <section key={code}>
                          <h4>{languageName(code)}</h4>
                          <p
                            lang={code}
                            dir={
                              languages.find((l) => l.code === code)?.direction
                            }
                          >
                            <strong>{tr.title}</strong>
                          </p>
                          <p
                            className="narration-text"
                            lang={code}
                            dir={
                              languages.find((l) => l.code === code)?.direction
                            }
                          >
                            {tr.text}
                          </p>
                        </section>
                      ),
                    )}
                  </details>
                  <SourceAttribution
                    source={importPreview.draft.source}
                    vi={vi}
                  />
                  <p>
                    {vi
                      ? "Áp dụng sẽ thay tên, địa chỉ, danh mục, tọa độ, nguồn và các bài AI bên trên. Các ngôn ngữ khác và ảnh đang chọn được giữ lại."
                      : "Applying replaces the name, address, category, coordinates, source and the AI narrations shown above. Other languages and the selected image are preserved."}
                  </p>
                  <button
                    className="button primary"
                    onClick={() => {
                      if (
                        (form.name.trim() ||
                          form.address.trim() ||
                          form.latitude !== null ||
                          form.longitude !== null ||
                          form.category_id !== saved.category_id ||
                          Object.values(form.translations).some(
                            (tr) => tr.title || tr.text,
                          )) &&
                        !window.confirm(
                          vi
                            ? "Thay các trường hiện có bằng bản xem trước Wikipedia?"
                            : "Replace existing fields with this Wikipedia preview?",
                        )
                      )
                        return;
                      setForm((current) => ({
                        ...current,
                        ...importPreview.draft,
                        auto_narration_enabled: Boolean(
                          importPreview.draft.latitude != null &&
                          importPreview.draft.longitude != null &&
                          current.auto_narration_enabled,
                        ),
                        translations: {
                          ...current.translations,
                          ...Object.fromEntries(
                            Object.entries(
                              importPreview.draft.translations,
                            ).map(([code, tr]) => [
                              code,
                              {
                                ...tr,
                                tts_ready: Boolean(tr.title && tr.text),
                              },
                            ]),
                          ),
                        },
                      }));
                      setImportPreview(null);
                      setFeedback(
                        vi
                          ? "Đã điền bản nháp từ Wikipedia. Kiểm tra các trường trước khi lưu."
                          : "Wikipedia details applied to the form. Review the fields before saving.",
                      );
                    }}
                  >
                    {vi ? "Dùng thông tin này" : "Use these details"}
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => setImportPreview(null)}
                  >
                    {vi ? "Bỏ đề xuất" : "Discard proposal"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {form.source && (
          <div className="wikipedia-review">
            <strong>
              {vi
                ? "Nội dung AI · Cần kiểm tra trước khi xuất bản"
                : "AI draft · Review before publishing"}
            </strong>
            {form.source.warnings.length > 0 && (
              <ul>
                {form.source.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
            <SourceAttribution
              source={form.source}
              vi={vi}
              imageUsed={!form.image_id}
            />
          </div>
        )}
        <label className="field-label">
          {vi ? "Tên địa điểm" : "Place name"}{" "}
          <span className="required">*</span>
          <input
            className="input"
            id="place-name"
            aria-label={vi ? "Tên địa điểm" : "Place name"}
            aria-invalid={attempted && !form.name.trim()}
            aria-describedby={
              attempted && !form.name.trim() ? "place-name-error" : undefined
            }
            required
            maxLength={180}
            value={form.name}
            placeholder={
              vi ? "Ví dụ: Bưu điện Trung tâm" : "e.g. Central Post Office"
            }
            onChange={(e) => update("name", e.target.value)}
          />
          {attempted && !form.name.trim() && (
            <small id="place-name-error" className="field-error">
              {vi ? "Nhập tên địa điểm." : "Enter a place name."}
            </small>
          )}
        </label>
        <label className="field-label">
          {vi ? "Danh mục" : "Category"} <span className="required">*</span>
          <select
            id="place-category"
            aria-label={vi ? "Danh mục" : "Category"}
            aria-invalid={attempted && !categoryReady}
            aria-describedby={
              attempted && !categoryReady ? "place-category-error" : undefined
            }
            className="input"
            required
            value={form.category_id}
            onChange={(e) => update("category_id", e.target.value)}
          >
            <option value="">
              {vi ? "Chọn danh mục" : "Choose a category"}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {getCategoryLabel(c, locale)}
              </option>
            ))}
          </select>
          {attempted && !categoryReady && (
            <small id="place-category-error" className="field-error">
              {vi ? "Chọn danh mục." : "Choose a category."}
            </small>
          )}
        </label>
        <label className="field-label">
          {vi ? "Địa chỉ" : "Address"}
          <input
            id="place-address"
            aria-label={vi ? "Địa chỉ" : "Address"}
            aria-invalid={attempted && !form.address.trim()}
            aria-describedby={
              attempted && !form.address.trim()
                ? "place-address-error"
                : undefined
            }
            required
            className="input"
            value={form.address}
            maxLength={300}
            onChange={(e) => update("address", e.target.value)}
            placeholder={vi ? "Số nhà, tên đường, khu vực" : "Street address"}
          />
          {attempted && !form.address.trim() && (
            <small id="place-address-error" className="field-error">
              {vi ? "Nhập địa chỉ." : "Enter an address."}
            </small>
          )}
        </label>
        <label className="field-label">
          {vi ? "Mô tả ngắn" : "Short description"}
          <textarea
            className="input"
            rows={3}
            aria-label={vi ? "Mô tả ngắn" : "Short description"}
            maxLength={2000}
            value={form.short_description ?? ""}
            onChange={(event) =>
              update("short_description", event.target.value)
            }
          />
        </label>
        <div className="field-label">
          {vi ? "Ảnh đại diện" : "Cover image"}
          <div className="image-upload">
            {imagePreview ? (
              <img
                className="staged-image"
                src={imagePreview}
                alt={form.name}
              />
            ) : (
              <Cover poi={form} />
            )}
            <div>
              <label className="button secondary upload-label">
                <ImagePlus size={16} />
                {form.image_id
                  ? vi
                    ? "Đổi ảnh"
                    : "Change image"
                  : vi
                    ? "Chọn ảnh"
                    : "Choose an image"}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => upload(e.target.files?.[0], "image")}
                  disabled={busy || locked}
                />
              </label>
              <small>JPG, PNG, WebP · {vi ? "Tối đa" : "Up to"} 10 MB</small>
            </div>
          </div>
        </div>
        <div id="place-location" tabIndex={-1}>
          {attempted && !locationReady && (
            <p className="field-error" role="alert">
              {vi
                ? "Nhập cặp tọa độ hợp lệ, bán kính nguyên từ 20–1000 m. Tự thuyết minh cần tọa độ."
                : "Enter a valid coordinate pair and an integer radius of 20–1000 m. Automatic narration requires coordinates."}
            </p>
          )}
          <LocationEditor
            value={form}
            saved={saved}
            vi={vi}
            disabled={busy || locked}
            onChange={(point) =>
              setForm((current) => ({ ...current, ...point }))
            }
          />
        </div>
      </fieldset>
    </section>
  );
}
