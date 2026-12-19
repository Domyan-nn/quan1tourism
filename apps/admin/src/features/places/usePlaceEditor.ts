import { api, ApiError } from "@quan1/api-client";
import type {
  Audit,
  Category,
  Language,
  Locale,
  NarrationReview,
  Poi,
  Release,
  User,
  WikipediaDraft,
} from "@quan1/contracts";
import { BookOpen, FileCheck2, MapPin } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { messages, type UiLocale } from "../../shared/i18n";
import { displayedReviews } from "../narration/narration-review";

export type EditorProps = {
  initial: Poi | "new";
  initialPreview?: boolean;
  categories: Category[];
  languages: Language[];
  user: User;
  locale: UiLocale;
  onClose: () => void;
  onSaved: (message: string) => void;
  onPersisted: (poi: Poi) => void;
  navigationGuard: RefObject<() => boolean>;
};
type HistoryData = { events: Audit[]; releases: Release[] };
const inputData = (p: Poi) => ({
  name: p.name,
  address: p.address,
  short_description: p.short_description ?? "",
  status: "draft",
  category_id: p.category_id,
  latitude: p.latitude,
  longitude: p.longitude,
  trigger_radius_m: p.trigger_radius_m ?? 100,
  auto_narration_enabled: p.auto_narration_enabled ?? false,
  source: p.source ?? null,
  translations: Object.fromEntries(
    Object.entries(p.translations).map(([l, tr]) => [
      l,
      { title: tr.title, text: tr.text },
    ]),
  ),
  revision: p.revision,
});

export function usePlaceEditor({
  initial,
  initialPreview = false,
  categories,
  languages,
  user,
  locale,
  onClose,
  onSaved,
  onPersisted,
  navigationGuard,
}: EditorProps) {
  const vi = locale === "vi",
    t = messages[locale];
  const initialPoi: Poi =
    initial === "new"
      ? {
          id: "",
          name: "",
          address: "",
          category_id: categories[0]?.id ?? "",
          latitude: null,
          longitude: null,
          source: null,
          status: "draft",
          revision: 1,
          updated_at: new Date().toISOString(),
          image_id: null,
          cover: 0,
          translations: Object.fromEntries(
            languages.map((language) => [
              language.code,
              { title: "", text: "", tts_ready: false },
            ]),
          ),
          has_published: false,
          note: "",
          is_demo: false,
        }
      : initial;
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [saved, setSaved] = useState(initialPoi);
  const [form, setForm] = useState(initialPoi);
  const [step, setStep] = useState(
    initial !== "new" &&
      ["in_review", "approved", "archived"].includes(initial.status)
      ? 2
      : 0,
  );
  const [lang, setLang] = useState<Locale>("vi");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [proposalDirty, setProposalDirty] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [preview, setPreview] = useState(initialPreview);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [historyError, setHistoryError] = useState("");
  const [confirm, setConfirm] = useState<"archive" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [confirmedReview, setConfirmedReview] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [savedAt, setSavedAt] = useState(
    initial === "new" ? "" : initial.updated_at,
  );
  const [method, setMethod] = useState<"manual" | "wikipedia">("manual");
  const [importPreview, setImportPreview] = useState<WikipediaDraft | null>(
    null,
  );
  const [sourceVerified, setSourceVerified] = useState(false);
  const [generateTarget, setGenerateTarget] = useState("en");
  const [generateFailed, setGenerateFailed] = useState(false);
  const [duplicates, setDuplicates] = useState<
    { id: string; name: string; address: string }[]
  >([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadAttempt = useRef<{
    id: string;
    poiId: string;
    revision: number;
    file: File;
  } | null>(null);
  const dirty =
    !!imageFile ||
    form.status !== saved.status ||
    JSON.stringify(inputData(form)) !== JSON.stringify(inputData(saved));
  const locked = user.role !== "admin";
  const administrator = user.role === "admin";
  const enabledLanguages = languages.filter((language) => language.enabled);
  const languageCodes = enabledLanguages.map((language) => language.code);
  const translation = (code: string) =>
    form.translations[code] ?? { title: "", text: "", tts_ready: false };
  const narrationReviews = displayedReviews(form, saved);
  const syncReviews = useCallback(
    (
      reviews: Record<string, NarrationReview>,
      revision: number,
      poiId: string,
    ) => {
      setSaved((current) =>
        current.revision === revision && current.id === poiId
          ? { ...current, narration_review: reviews }
          : current,
      );
      setForm((current) =>
        current.revision === revision && current.id === poiId
          ? { ...current, narration_review: reviews }
          : current,
      );
    },
    [],
  );
  const languageName = (code: string) =>
    languages.find((language) => language.code === code)?.native_name ?? code;
  const checklistLanguages = enabledLanguages.filter(
    (language) =>
      language.required ||
      translation(language.code).title.trim() ||
      translation(language.code).text.trim(),
  );
  const categoryReady = categories.some((c) => c.id === form.category_id);
  const basicReady = Boolean(
    form.name.trim() && form.address.trim() && categoryReady,
  );
  const locationReady =
    (form.latitude === null) === (form.longitude === null) &&
    (form.latitude === null ||
      (Number.isFinite(form.latitude) && Math.abs(form.latitude) <= 90)) &&
    (form.longitude === null ||
      (Number.isFinite(form.longitude) && Math.abs(form.longitude) <= 180)) &&
    Number.isInteger(form.trigger_radius_m ?? 100) &&
    (form.trigger_radius_m ?? 100) >= 20 &&
    (form.trigger_radius_m ?? 100) <= 1000 &&
    (!form.auto_narration_enabled || form.latitude !== null);
  const narrationReady = checklistLanguages.every(
    ({ code }) =>
      translation(code).title.trim() && translation(code).text.trim(),
  );
  const ready = basicReady && locationReady && narrationReady;
  const saveState = busy
    ? t.saving
    : error
      ? vi
        ? "Lưu chưa hoàn tất — xem thông báo"
        : "Save incomplete — see message"
      : proposalDirty
        ? vi
          ? "Đề xuất AI đã sửa — dùng bản này để lưu"
          : "AI proposal edited — apply this version to save"
        : dirty
          ? vi
            ? "Có thay đổi chưa lưu"
            : "Unsaved changes"
          : !saved.id
            ? vi
              ? "Chưa lưu địa điểm mới"
              : "New place has not been saved"
            : `${vi ? "Đã lưu lúc" : "Saved at"} ${new Date(savedAt || saved.updated_at).toLocaleTimeString(vi ? "vi-VN" : "en-GB", { timeZone: "Asia/Bangkok" })}`;
  const steps = [
    {
      icon: MapPin,
      title: t.step1,
      short: vi ? "Tên, vị trí & ảnh" : "Name, location & photo",
    },
    {
      icon: BookOpen,
      title: vi ? "Thuyết minh" : "Narration",
      short: vi ? "Chọn ngôn ngữ & viết bài" : "Choose a language & write",
    },
    {
      icon: FileCheck2,
      title: vi ? "Kiểm tra & công bố" : "Review & publish",
      short: vi ? "Sẵn sàng đến du khách" : "Ready for your visitors",
    },
  ];

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  useEffect(() => {
    setConfirmedReview(false);
  }, [saved.id, saved.revision]);
  useEffect(() => {
    if (saved.id || !form.name.trim()) {
      setDuplicates([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api<{ items: typeof duplicates }>("/admin/pois/check-duplicates", {
        method: "POST",
        body: JSON.stringify(inputData(form)),
        signal: controller.signal,
      })
        .then((result) => {
          if (!controller.signal.aborted) setDuplicates(result.items);
        })
        .catch(() => {
          /* Saving always checks again on the server. */
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [saved.id, form.name, form.source]);
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (dirty || proposalDirty || busy) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, proposalDirty, busy]);
  useEffect(() => {
    navigationGuard.current = () =>
      !busy &&
      (!(dirty || proposalDirty) ||
        window.confirm(
          vi
            ? "Bạn có thay đổi chưa lưu. Rời trang và bỏ các thay đổi này?"
            : "You have unsaved changes. Leave and discard them?",
        ));
    return () => {
      navigationGuard.current = () => true;
    };
  }, [dirty, proposalDirty, busy, vi, navigationGuard]);
  useEffect(() => {
    if (!saved.id) return;
    let ignore = false;
    api<HistoryData>(`/admin/pois/${saved.id}/history`)
      .then((h) => {
        if (!ignore) {
          setHistory(h);
          setHistoryError("");
        }
      })
      .catch((e) => {
        if (!ignore) setHistoryError(e.message);
      });
    return () => {
      ignore = true;
    };
  }, [saved.id, saved.revision]);

  function close() {
    if (!navigationGuard.current()) return;
    onClose();
  }
  function focusField(target: number, id: string, code?: string) {
    setStep(target);
    if (code) setLang(code);
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      if (field) {
        const details = field.closest("details");
        if (details) details.open = true;
        if (id === "place-location") {
          const location = field.querySelector("details");
          if (location) location.open = true;
        }
        field.scrollIntoView({ block: "center" });
        field.focus({ preventScroll: true });
      }
    });
  }
  function update(key: keyof Poi, value: unknown) {
    setForm((p) => ({ ...p, [key]: value }));
    setFeedback("");
  }
  function updateTranslation(key: "title" | "text", value: string) {
    setForm((p) => ({
      ...p,
      translations: {
        ...p.translations,
        [lang]: {
          ...(p.translations[lang] ?? {
            title: "",
            text: "",
            tts_ready: false,
          }),
          [key]: value,
        },
      },
    }));
    setFeedback("");
  }
  function accept(p: Poi) {
    setSaved(p);
    setForm(p);
    setSavedAt(new Date().toISOString());
    onPersisted(p);
    onSaved(vi ? "Đã lưu nội dung." : "Content saved.");
  }
  async function persist(): Promise<Poi> {
    setAttempted(true);
    if (!basicReady || !locationReady) {
      focusField(
        0,
        !form.name.trim()
          ? "place-name"
          : !categoryReady
            ? "place-category"
            : !form.address.trim()
              ? "place-address"
              : "place-location",
      );
      throw new Error(
        vi
          ? "Kiểm tra tên, danh mục, địa chỉ và cấu hình vị trí bên dưới. Dữ liệu đang nhập được giữ lại."
          : "Check the name, category, address and location settings below. Your edits are preserved.",
      );
    }
    if (!dirty && saved.id) return saved;
    let p = saved;
    let pendingImage = imageFile;
    const checkpoint = (value: Poi) => {
      setSaved(value);
      setSavedAt(new Date().toISOString());
      onPersisted(value);
      setForm((current) => ({
        ...current,
        id: value.id,
        revision: value.revision,
        image_id: value.image_id,
        has_published: value.has_published,
        narration_meta: value.narration_meta,
        narration_review: value.narration_review,
      }));
    };
    const sendImage = async () => {
      const attempt = uploadAttempt.current!;
      const body = new FormData();
      body.append("file", attempt.file);
      try {
        p = await api<Poi>(
          `/admin/pois/${attempt.poiId}/upload?kind=image&revision=${attempt.revision}&upload_id=${attempt.id}`,
          { method: "POST", body },
        );
      } catch (error) {
        const cause = error as ApiError;
        if (cause.status === 409) setConflict(true);
        const message =
          cause.status === 409
            ? vi
              ? "Thông tin đã lưu; phiên bản đã thay đổi. Dữ liệu đang nhập và ảnh được giữ lại. Mở lại địa điểm để đối chiếu trước khi lưu tiếp."
              : "Information was saved; the revision changed. Your form and image are preserved. Reopen the place and compare before saving again."
            : cause.status === 0 ||
                (cause.status >= 500 && cause.status !== 503)
              ? vi
                ? "Thông tin đã lưu; chưa xác nhận ảnh tải lên. Bấm Lưu thay đổi để kiểm tra và thử lại ảnh."
                : "Information was saved; the image upload is unconfirmed. Save changes to check and retry the image."
              : vi
                ? "Thông tin đã lưu, ảnh chưa tải lên. Bấm Lưu thay đổi để thử lại ảnh."
                : "Information was saved, but the image was not uploaded. Save changes to retry the image.";
        throw new Error(`${message} ${cause.message}`);
      }
      checkpoint(p);
      // A later visibility failure must never upload an already saved image again.
      setImageFile(null);
      uploadAttempt.current = null;
      pendingImage = null;
    };
    // Resolve an uncertain upload before writing further form edits. The same
    // upload ID lets the backend acknowledge an earlier committed request.
    if (uploadAttempt.current) await sendImage();
    const content = (value: Poi) =>
      JSON.stringify({ ...inputData(value), status: "draft", revision: 0 });
    if (!p.id || content(form) !== content(p)) {
      p = await api<Poi>(p.id ? `/admin/pois/${p.id}` : "/admin/pois", {
        method: p.id ? "PUT" : "POST",
        body: JSON.stringify({
          ...inputData(form),
          revision: p.revision,
          ...(pendingImage ? { status: "draft" } : {}),
        }),
      });
      checkpoint(p);
    }
    if (pendingImage) {
      uploadAttempt.current = {
        id: crypto.randomUUID().replaceAll("-", ""),
        poiId: p.id,
        revision: p.revision,
        file: pendingImage,
      };
      await sendImage();
    }
    accept(p);
    return p;
  }
  async function save(next?: number) {
    setBusy(true);
    setError("");
    setConflict(false);
    setFeedback("");
    try {
      await persist();
      setFeedback(vi ? "Đã lưu thay đổi." : "Changes saved.");
      if (next !== undefined) setStep(next);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveAndGenerate() {
    setBusy(true);
    setError("");
    setFeedback("");
    let persisted = false;
    try {
      const poi = await persist();
      persisted = true;
      const ai = await api<{ ready: boolean }>("/admin/ai/status");
      if (!ai.ready)
        throw new Error(
          vi
            ? "Worker chưa kết nối. Kết nối worker rồi thử lại."
            : "The worker is unavailable. Connect it and retry.",
        );
      await api(`/admin/pois/${poi.id}/narration-jobs`, {
        method: "POST",
        body: JSON.stringify({
          revision: poi.revision,
          language_codes: [generateTarget],
          confirmed_source: sourceVerified,
          replace_existing: false,
        }),
      });
      setGenerateFailed(false);
      setLang(generateTarget);
      setFeedback(
        vi
          ? "Đã lưu nháp và tạo tác vụ AI. Theo dõi ngôn ngữ đã chọn bên dưới."
          : "Draft saved and AI job queued. Follow the selected language below.",
      );
    } catch (e) {
      setGenerateFailed(persisted);
      setError(
        `${persisted ? (vi ? "Đã lưu nháp, chưa tạo được tác vụ AI. Thử lại chỉ tạo tác vụ cho địa điểm đã lưu. " : "Draft saved, but the AI job could not be queued. Retry uses the saved place. ") : ""}${(e as Error).message}`,
      );
    } finally {
      setBusy(false);
    }
  }
  function upload(file: File | undefined, _kind: "image") {
    if (!file) return;
    setError("");
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    ) {
      setError(
        vi
          ? "Chọn JPG, PNG hoặc WebP, tối đa 10 MB."
          : "Choose JPG, PNG or WebP up to 10 MB.",
      );
      return;
    }
    if (uploadAttempt.current) {
      setError(
        vi
          ? "Lần tải ảnh trước chưa được xác nhận. Bấm Lưu thay đổi để kiểm tra trước khi chọn ảnh khác."
          : "The previous image upload is unconfirmed. Save changes to check it before choosing another image.",
      );
      return;
    }
    setImageFile(file);
    setFeedback(
      vi
        ? "Ảnh sẽ được tải lên khi lưu thay đổi."
        : "The image will upload when you save changes.",
    );
  }
  async function action(type: string, releaseId?: string) {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const p = dirty ? await persist() : saved;
      const result = await api<Poi>(`/admin/pois/${p.id}/actions`, {
        method: "POST",
        body: JSON.stringify({
          action: type,
          revision: p.revision,
          note,
          release_id: releaseId,
          confirmed_review: type === "approve" && confirmedReview,
        }),
      });
      accept(result);
      setConfirm(null);
      setNote("");
      setFeedback(
        (
          {
            submit: vi
              ? "Đã gửi duyệt. Người duyệt sẽ kiểm tra trước khi xuất bản."
              : "Submitted. A reviewer will check the content.",
            approve: vi
              ? "Đã duyệt nội dung. Bạn có thể xuất bản khi sẵn sàng."
              : "Approved. Publish when ready.",
            publish: vi
              ? "Đã xuất bản. Du khách có thể xem và nghe nội dung này."
              : "Published. Visitors can now see and hear this content.",
            reject: vi
              ? "Đã gửi yêu cầu chỉnh sửa cho biên tập viên."
              : "Returned to the editor with feedback.",
            archive: vi
              ? "Đã lưu trữ. Địa điểm không còn xuất hiện trên trang du khách."
              : "Archived. The place is hidden from the visitor website.",
            restore: vi
              ? "Đã khôi phục thành bản nháp mới. Hãy kiểm tra và gửi duyệt lại."
              : "Restored as a new draft. Check and resubmit for review.",
          } as Record<string, string>
        )[type],
      );
      if (type === "restore") setStep(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const actionNames: Record<string, string> = {
    create: vi ? "Tạo địa điểm" : "Created",
    update: vi ? "Cập nhật bản nháp" : "Draft updated",
    upload: vi ? "Tải tệp lên" : "File uploaded",
    submit: vi ? "Gửi duyệt" : "Submitted",
    approve: vi ? "Duyệt nội dung" : "Approved",
    reject: vi ? "Yêu cầu chỉnh sửa" : "Changes requested",
    publish: vi ? "Xuất bản" : "Published",
    archive: vi ? "Lưu trữ" : "Archived",
    restore: vi ? "Khôi phục bản nháp" : "Draft restored",
    ai_supplement: vi ? "Tạo tác vụ thuyết minh AI" : "AI narration queued",
    ai_translation_save: vi
      ? "Áp dụng bản AI vào nháp"
      : "AI proposal saved to draft",
    ai_translation_discard: vi ? "Bỏ đề xuất AI" : "AI proposal discarded",
  };

  return {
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
  };
}
export type EditorState = ReturnType<typeof usePlaceEditor>;
