import { api, ApiError } from "@quan1/api-client";
import type {
  Category,
  Language,
  Page,
  Poi,
  Summary,
  User,
} from "@quan1/contracts";
import {
  BookOpen,
  FileCheck2,
  Globe2,
  LayoutDashboard,
  MapPin,
  Route,
  Tags,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { messages, type UiLocale } from "../shared/i18n";
import { editorId, useAdminRoute } from "./useAdminRoute";

export type View =
  "overview" | "places" | "tours" | "categories" | "languages" | "review";
const views: View[] = [
  "overview",
  "places",
  "tours",
  "categories",
  "languages",
  "review",
];
export const nav = [
  { id: "overview", icon: LayoutDashboard },
  { id: "places", icon: MapPin },
  { id: "tours", icon: Route },
  { id: "categories", icon: Tags },
  { id: "languages", icon: Globe2 },
  { id: "review", icon: FileCheck2 },
] as const;
const emptySummary: Summary = {
  total: 0,
  published: 0,
  in_review: 0,
  draft: 0,
  tts_ready: 0,
  translations_ready: 0,
};
function listContext() {
  try {
    return JSON.parse(sessionStorage.getItem("quan1-place-list") || "{}");
  } catch {
    return {};
  }
}

export function useAdminController() {
  const previousList = useRef(listContext());
  const route = useAdminRoute();
  const routeId = editorId(route.hash);
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [editorRetry, setEditorRetry] = useState(0);
  const [editorKey, setEditorKey] = useState(0);
  const listScroll = useRef<number>(previousList.current.scroll ?? 0);
  const restoreScroll = useRef(true);
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [locale, setLocale] = useState<UiLocale>(() =>
    localStorage.getItem("quan1-locale") === "en" ? "en" : "vi",
  );
  const [large, setLarge] = useState(
    () => localStorage.getItem("quan1-large") === "true",
  );
  const [view, setView] = useState<View>(() =>
    views.includes(location.hash.slice(1) as View)
      ? (location.hash.slice(1) as View)
      : views.includes(previousList.current.view)
        ? previousList.current.view
        : "places",
  );
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [narrow, setNarrow] = useState(
    () => matchMedia("(max-width: 760px)").matches,
  );
  const [summary, setSummary] = useState(emptySummary);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalogsLoaded, setCatalogsLoaded] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  const enabledLanguages = languages.filter((language) => language.enabled);
  const languageCodes = enabledLanguages.map((language) => language.code);
  const [data, setData] = useState<Page<Poi>>({
    items: [],
    total: 0,
    page: 1,
    page_size: 8,
  });
  const [query, setQuery] = useState<string>(previousList.current.query ?? "");
  const [debounced, setDebounced] = useState<string>(
    previousList.current.query ?? "",
  );
  const [status, setStatus] = useState<string>(
    previousList.current.status ?? "",
  );
  const [category, setCategory] = useState<string>(
    previousList.current.category ?? "",
  );
  const [sort, setSort] = useState<string>(
    previousList.current.sort ?? "views",
  );
  const [page, setPage] = useState<number>(previousList.current.page ?? 1);
  const [pageSize, setPageSize] = useState(
    () =>
      previousList.current.pageSize ??
      (matchMedia("(max-width: 760px)").matches ? 4 : 8),
  );
  const [layout, setLayout] = useState<"list" | "grid">(
    previousList.current.layout === "grid" ? "grid" : "list",
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [authError, setAuthError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<Poi | "new" | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [toast, setToast] = useState("");
  const [categoryDialog, setCategoryDialog] = useState(false);
  const [categoryEditing, setCategoryEditing] = useState<Category | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryNameVi, setCategoryNameVi] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const t = messages[locale];
  useEffect(() => {
    const toggle = () =>
      setLocale((current) => (current === "vi" ? "en" : "vi"));
    window.addEventListener("quan1-ui-language", toggle);
    return () => window.removeEventListener("quan1-ui-language", toggle);
  }, []);
  const date = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });

  useEffect(() => {
    api<User>("/admin/auth/me")
      .then(setUser)
      .catch((e) => {
        if (!(e instanceof ApiError) || e.status !== 401)
          setAuthError(e.message);
      })
      .finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    localStorage.setItem("quan1-locale", locale);
  }, [locale]);
  useEffect(() => {
    document.documentElement.classList.toggle("large-text", large);
    localStorage.setItem("quan1-large", String(large));
  }, [large]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const media = matchMedia("(max-width: 760px)");
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onHash = () => {
      const v = route.hash.slice(1);
      if (views.includes(v as View)) {
        setView(v as View);
      }
    };
    onHash();
  }, [route.hash]);
  useEffect(() => {
    if (!user || !routeId) {
      setEditing(null);
      return;
    }
    if (routeId === "new") {
      setEditorLoading(false);
      setEditing("new");
      setEditorKey((n) => n + 1);
      setEditorError("");
      return;
    }
    if (editing !== "new" && editing?.id === routeId) return;
    const controller = new AbortController();
    setEditing(null);
    setEditorLoading(true);
    setEditorError("");
    api<Poi>(`/admin/pois/${encodeURIComponent(routeId)}`, {
      signal: controller.signal,
    })
      .then((poi) => {
        if (!controller.signal.aborted) {
          setEditing(poi);
          setEditorKey((n) => n + 1);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setEditorError(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setEditorLoading(false);
      });
    return () => controller.abort();
  }, [routeId, user, editorRetry]);
  useEffect(() => {
    if (!routeId && !loading && restoreScroll.current) {
      requestAnimationFrame(() => {
        window.scrollTo(0, listScroll.current);
        restoreScroll.current = false;
      });
    }
  }, [routeId, loading]);
  useEffect(() => {
    if (routeId) {
      restoreScroll.current = true;
      window.scrollTo(0, 0);
    }
  }, [routeId]);
  useEffect(() => {
    const remember = () => {
      if (!routeId && !restoreScroll.current)
        listScroll.current = window.scrollY;
      try {
        sessionStorage.setItem(
          "quan1-place-list",
          JSON.stringify({
            view,
            query,
            status,
            category,
            sort,
            page,
            pageSize,
            layout,
            scroll: listScroll.current,
          }),
        );
      } catch {
        /* The form does not depend on browser storage. */
      }
    };
    remember();
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [routeId, view, query, status, category, sort, page, pageSize, layout]);
  useEffect(() => {
    document.title = `${routeId ? (editing && editing !== "new" ? editing.name : t.add) : t[view]} · Saigon Stories`;
  }, [view, t, routeId, editing]);
  useEffect(() => {
    if (!user) return;
    if (view === "tours") {
      setLoading(false);
      setError("");
      return;
    }
    let ignore = false;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      q: debounced,
      status: view === "review" ? "in_review" : status,
      category,
      sort,
      page: String(view === "languages" ? 1 : page),
      page_size: String(view === "languages" ? 100 : pageSize),
    });
    Promise.all([
      api<Page<Poi>>(`/admin/pois?${params}`),
      api<Summary>("/admin/summary"),
      api<Category[]>("/admin/categories"),
      api<Language[]>("/admin/languages"),
    ])
      .then(([list, stats, cats, langs]) => {
        if (!ignore) {
          setData(list);
          setSummary(stats);
          setCategories(cats);
          setLanguages(langs);
          setCatalogsLoaded(true);
        }
      })
      .catch((e) => {
        if (!ignore) {
          setError(e.message);
          if (e instanceof ApiError && e.status === 401) setUser(null);
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [user, debounced, status, category, sort, page, pageSize, refresh, view]);

  function navigate(v: View) {
    if (!route.go(`#${v}`)) return;
    setView(v);
    setPage(1);
    setStatus("");
    setCategory("");
    setQuery("");
    setMenu(false);
  }
  function openEditor(poi: Poi | "new", preview = false) {
    listScroll.current = window.scrollY;
    restoreScroll.current = true;
    if (
      route.go(`#places/${poi === "new" ? "new" : encodeURIComponent(poi.id)}`)
    ) {
      setPreviewing(preview);
    }
  }
  function closeEditor() {
    route.go(`#${view}`, false, true);
    setEditing(null);
    setPreviewing(false);
    setRefresh((n) => n + 1);
  }
  function persisted(poi: Poi) {
    setEditing(poi);
    if (routeId === "new")
      route.go(`#places/${encodeURIComponent(poi.id)}`, true, true);
  }
  function notify(message: string) {
    setToast(message);
    setRefresh((x) => x + 1);
  }
  function clearFilters() {
    setQuery("");
    setStatus("");
    setCategory("");
    setPage(1);
  }
  async function logout() {
    if (!route.guard.current()) return;
    try {
      await api("/auth/logout", { method: "POST" });
      setMenu(false);
      setUser(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function createCategory(e: FormEvent) {
    e.preventDefault();
    setCategoryBusy(true);
    setCategoryError("");
    try {
      await api(
        categoryEditing
          ? `/admin/categories/${categoryEditing.id}`
          : "/admin/categories",
        {
          method: categoryEditing ? "PUT" : "POST",
          body: JSON.stringify({
            name: categoryName,
            name_vi: categoryNameVi,
            color:
              categoryEditing?.color ??
              ["green", "orange", "purple", "blue"][categories.length % 4],
          }),
        },
      );
      setCategoryDialog(false);
      setCategoryName("");
      setCategoryNameVi("");
      setCategoryEditing(null);
      notify(locale === "vi" ? "Đã lưu danh mục." : "Category saved.");
    } catch (e) {
      setCategoryError((e as Error).message);
    } finally {
      setCategoryBusy(false);
    }
  }
  async function deleteCategory() {
    if (!deleteTarget) return;
    setCategoryBusy(true);
    setCategoryError("");
    try {
      await api(`/admin/categories/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      notify(
        locale === "vi" ? "Đã xóa danh mục trống." : "Empty category deleted.",
      );
    } catch (e) {
      setCategoryError((e as Error).message);
    } finally {
      setCategoryBusy(false);
    }
  }
  const categoryFor = (id: string) => categories.find((c) => c.id === id);
  const title =
    view === "overview"
      ? `${t.welcome}, ${user?.name.split(" ").slice(-1)[0] ?? ""} ☀`
      : t[view];
  const subtitle =
    view === "overview"
      ? t.today
      : view === "languages"
        ? t.langDesc
        : view === "tours"
          ? locale === "vi"
            ? "Kết nối những câu chuyện thành một hành trình tham quan."
            : "Connect stories into a journey through the city."
          : view === "categories"
            ? t.categoryDesc
            : view === "review"
              ? t.reviewDesc
              : t.description;
  const stats = [
    {
      label: t.allPlaces,
      value: summary.total,
      icon: MapPin,
      color: "green",
      caption:
        locale === "vi" ? "trong không gian của bạn" : "in your workspace",
    },
    {
      label: t.published,
      value: summary.published,
      icon: Globe2,
      color: "blue",
      caption: locale === "vi" ? "sẵn sàng cho du khách" : "ready for visitors",
    },
    {
      label: t.translated,
      value: summary.translations_ready,
      icon: BookOpen,
      color: "purple",
      caption: enabledLanguages
        .filter((language) => language.required)
        .map((language) =>
          locale === "vi" ? language.native_name : language.name,
        )
        .join(" · "),
    },
    {
      label: t.waiting,
      value: summary.in_review,
      icon: FileCheck2,
      color: "orange",
      caption:
        locale === "vi" ? "cần kiểm tra nội dung" : "ready for a closer look",
    },
  ];

  return {
    authError,
    catalogsLoaded,
    categories,
    category,
    categoryBusy,
    categoryDialog,
    categoryEditing,
    categoryError,
    categoryFor,
    categoryName,
    categoryNameVi,
    checking,
    clearFilters,
    closeEditor,
    createCategory,
    data,
    date,
    deleteCategory,
    deleteTarget,
    editing,
    editorError,
    editorKey,
    editorLoading,
    enabledLanguages,
    error,
    help,
    languageCodes,
    languages,
    large,
    layout,
    loading,
    locale,
    logout,
    menu,
    narrow,
    navigate,
    notify,
    online,
    openEditor,
    page,
    pageSize,
    persisted,
    previewing,
    query,
    route,
    routeId,
    setCategory,
    setCategoryDialog,
    setCategoryEditing,
    setCategoryError,
    setCategoryName,
    setCategoryNameVi,
    setDeleteTarget,
    setEditorRetry,
    setHelp,
    setLarge,
    setLayout,
    setLocale,
    setMenu,
    setPage,
    setPageSize,
    setQuery,
    setRefresh,
    setSettings,
    setSort,
    setStatus,
    setToast,
    setUser,
    settings,
    sort,
    stats,
    status,
    subtitle,
    summary,
    t,
    title,
    toast,
    user,
    view,
  };
}
export type AppState = ReturnType<typeof useAdminController>;
