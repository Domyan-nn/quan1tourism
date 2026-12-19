import { getCategoryLabel } from "@quan1/contracts";
import {
  ArrowDownWideNarrow,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Grid2X2,
  Headphones,
  List,
  MapPin,
  Search,
  Tags,
  Volume2,
  X,
} from "lucide-react";
import { Badge, Cover, Empty } from "../shared/components";
import type { AppState } from "./useAdminController";
export function AdminPlaces({
  categories,
  category,
  categoryFor,
  clearFilters,
  data,
  enabledLanguages,
  languageCodes,
  layout,
  loading,
  locale,
  narrow,
  openEditor,
  page,
  pageSize,
  query,
  setCategory,
  setLayout,
  setPage,
  setPageSize,
  setQuery,
  setSort,
  setStatus,
  sort,
  status,
  summary,
  t,
  user,
  view,
}: Pick<
  AppState,
  | "categories"
  | "category"
  | "categoryFor"
  | "clearFilters"
  | "data"
  | "enabledLanguages"
  | "languageCodes"
  | "layout"
  | "loading"
  | "locale"
  | "narrow"
  | "openEditor"
  | "page"
  | "pageSize"
  | "query"
  | "setCategory"
  | "setLayout"
  | "setPage"
  | "setPageSize"
  | "setQuery"
  | "setSort"
  | "setStatus"
  | "sort"
  | "status"
  | "summary"
  | "t"
  | "user"
  | "view"
> & { user: NonNullable<AppState["user"]> }) {
  return (
    (view === "places" || view === "review" || view === "languages") && (
      <section className="panel places-panel" aria-label={t[view]}>
        {view === "places" && (
          <div className="filter-tabs" role="group" aria-label={t.status}>
            {[
              { id: "", label: t.all, count: summary.total },
              { id: "published", label: t.published },
              { id: "draft", label: t.draft },
              { id: "in_review", label: t.waiting },
              { id: "approved", label: t.approved },
              { id: "archived", label: t.archived },
            ].map((tab) => (
              <button
                key={tab.id}
                className={status === tab.id ? "selected" : ""}
                onClick={() => {
                  setStatus(tab.id);
                  setPage(1);
                }}
                aria-pressed={status === tab.id}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span>{loading ? "–" : tab.count}</span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="toolbar">
          <label className="search-field">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t.search}
              aria-label={t.search}
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label={t.clear}>
                <X size={16} />
              </button>
            )}
          </label>
          <div className="toolbar-right">
            <label className="select-wrap">
              <Tags size={16} />
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                aria-label={t.category}
              >
                <option value="">{t.allCategories}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getCategoryLabel(c, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="select-wrap sort-select">
              <ArrowDownWideNarrow size={16} />
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                aria-label={
                  locale === "vi" ? "Sắp xếp địa điểm" : "Sort places"
                }
              >
                <option value="views">
                  {locale === "vi" ? "Lượt xem giảm dần" : "Most viewed"}
                </option>
                <option value="updated">{t.updated}</option>
                <option value="name">{t.nameSort}</option>
              </select>
            </label>
            {view === "places" && (
              <div className="view-toggle">
                <button
                  className={layout === "list" ? "active" : ""}
                  aria-label={t.listView}
                  aria-pressed={layout === "list"}
                  onClick={() => setLayout("list")}
                >
                  <List size={18} />
                </button>
                <button
                  className={layout === "grid" ? "active" : ""}
                  aria-label={t.gridView}
                  aria-pressed={layout === "grid"}
                  onClick={() => setLayout("grid")}
                >
                  <Grid2X2 size={17} />
                </button>
              </div>
            )}
          </div>
        </div>
        {loading ? (
          <div className="skeleton-list" aria-label={t.loading} role="status">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n}>
                <span />
                <i />
                <i />
                <i />
              </div>
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <Empty
            title={
              view === "review" && !query && !category
                ? t.emptyReview
                : t.noResults
            }
            description={
              view === "review" && !query && !category
                ? t.emptyReviewDesc
                : t.noResultsDesc
            }
          >
            {(query || status || category) && (
              <button className="button secondary" onClick={clearFilters}>
                {t.clear}
              </button>
            )}
          </Empty>
        ) : view === "languages" ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t.name}</th>
                  {enabledLanguages.map((language) => (
                    <th key={language.code}>{language.native_name}</th>
                  ))}
                  <th>{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="place-cell">
                        <Cover poi={p} />
                        <div>
                          <button
                            className="place-name"
                            onClick={() => openEditor(p)}
                          >
                            {p.name}
                          </button>
                          <small>
                            {getCategoryLabel(
                              categoryFor(p.category_id),
                              locale,
                            )}
                          </small>
                        </div>
                      </div>
                    </td>
                    {languageCodes.map((lang) => (
                      <td key={lang}>
                        <div className="translation-cell">
                          <span
                            className={
                              p.translations[lang]?.text ? "ready" : "missing"
                            }
                          >
                            <BookOpen size={14} />
                            {p.translations[lang]?.text
                              ? t.complete
                              : t.missing}
                          </span>
                          <span
                            className={
                              p.translations[lang]?.tts_ready
                                ? "ready"
                                : "missing"
                            }
                          >
                            <Volume2 size={14} />
                            {p.translations[lang]?.tts_ready
                              ? t.validAudio
                              : t.needAudio}
                          </span>
                        </div>
                      </td>
                    ))}
                    <td>
                      <button
                        className="row-edit"
                        onClick={() => openEditor(p)}
                      >
                        {t.edit}
                        <ArrowUpRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (layout === "grid" || narrow) &&
          (view === "places" || view === "review") ? (
          <div className="place-grid">
            {data.items.map((p) => (
              <article className="place-card" key={p.id}>
                <button
                  className="cover-button"
                  onClick={() => openEditor(p)}
                  aria-label={`${t.edit}: ${p.name}`}
                >
                  <Cover poi={p} large />
                </button>
                <div className="place-card-content">
                  <Badge status={p.status} t={t} />
                  {user.role === "admin" && (
                    <p className="card-statistics">
                      {locale === "vi" ? "Lượt xem" : "Views"}:{" "}
                      {p.view_count ?? 0} ·{" "}
                      {locale === "vi" ? "Lượt nghe" : "Listening starts"}:{" "}
                      {p.listen_count ?? 0}
                    </p>
                  )}
                  <h3>
                    <button onClick={() => openEditor(p)}>{p.name}</button>
                  </h3>
                  <p>
                    <MapPin size={13} />
                    {p.address}
                  </p>
                  <div className="card-bottom">
                    <span>
                      {getCategoryLabel(categoryFor(p.category_id), locale)}
                    </span>
                    <span className="language-chips">
                      {languageCodes
                        .filter((code) => p.translations[code]?.tts_ready)
                        .map((code) => code.toUpperCase())
                        .join(" · ")}
                    </span>
                  </div>
                  <button
                    className="button secondary small"
                    onClick={() => {
                      openEditor(p, true);
                    }}
                  >
                    <Eye size={14} />
                    {locale === "vi" ? "Xem trước" : "Preview"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.category}</th>
                  <th>{t.language}</th>
                  <th>{t.audio}</th>
                  <th>{t.status}</th>
                  {user.role === "admin" && (
                    <>
                      <th>{locale === "vi" ? "Lượt xem" : "Views"}</th>
                      <th>
                        {locale === "vi" ? "Lượt nghe" : "Listening starts"}
                      </th>
                    </>
                  )}
                  <th>{t.updatedAt}</th>
                  <th className="sr-only">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => {
                  const c = categoryFor(p.category_id);
                  const audio = languageCodes.filter(
                    (code) => p.translations[code]?.tts_ready,
                  ).length;
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="place-cell">
                          <Cover poi={p} />
                          <div>
                            <button
                              className="place-name"
                              onClick={() => openEditor(p)}
                            >
                              {p.name}
                            </button>
                            <small>
                              <MapPin size={11} />
                              {p.address.split(",")[0]}
                            </small>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`category-pill ${c?.color}`}>
                          {getCategoryLabel(c, locale) || "—"}
                        </span>
                      </td>
                      <td>
                        <div className="language-chips">
                          {enabledLanguages
                            .filter(
                              (language) =>
                                language.required ||
                                p.translations[language.code]?.tts_ready,
                            )
                            .map(({ code: l }) => (
                              <span
                                key={l}
                                className={
                                  p.translations[l]?.text
                                    ? "available"
                                    : "unavailable"
                                }
                                title={
                                  p.translations[l]?.text
                                    ? t.complete
                                    : t.missing
                                }
                              >
                                {l.toUpperCase()}
                                {p.translations[l]?.text && <Check size={10} />}
                              </span>
                            ))}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`audio-count ${enabledLanguages.filter((language) => language.required).every((language) => p.translations[language.code]?.tts_ready) ? "ready" : ""}`}
                          title={`${audio}/${languageCodes.length} ${t.validAudio}`}
                        >
                          <Headphones size={15} />
                          {audio}/{languageCodes.length}
                        </span>
                      </td>
                      <td>
                        <Badge status={p.status} t={t} />
                        {p.has_published && p.status !== "published" && (
                          <small className="live-note">
                            {locale === "vi"
                              ? "Có bản đang phát hành"
                              : "Live version available"}
                          </small>
                        )}
                      </td>
                      {user.role === "admin" && (
                        <>
                          <td>{p.view_count ?? 0}</td>
                          <td>{p.listen_count ?? 0}</td>
                        </>
                      )}
                      <td>
                        <span className="date-cell">
                          {new Intl.DateTimeFormat(
                            locale === "vi" ? "vi-VN" : "en-GB",
                            {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              timeZone: "Asia/Bangkok",
                            },
                          ).format(new Date(p.updated_at))}
                        </span>
                      </td>
                      <td>
                        <button
                          className="row-edit"
                          onClick={() => {
                            openEditor(p, true);
                          }}
                          aria-label={`${locale === "vi" ? "Xem trước" : "Preview"}: ${p.name}`}
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          className="row-edit"
                          onClick={() => openEditor(p)}
                          aria-label={`${t.edit}: ${p.name}`}
                          title={t.edit}
                        >
                          <ArrowUpRight size={17} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {view !== "languages" && (
          <div className="pagination">
            <span>
              {data.total > 0
                ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)}`
                : "0"}{" "}
              <span className="muted">
                / {data.total} {t.results}
              </span>
            </span>
            <div>
              <label className="per-page">
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label={t.perPage}
                >
                  {[4, 8, 16, 32].map((n) => (
                    <option key={n} value={n}>
                      {n} / {t.perPage}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="icon-button page-button"
                disabled={page === 1 || loading}
                onClick={() => setPage((p) => p - 1)}
                aria-label={t.previous}
              >
                <ChevronLeft size={17} />
              </button>
              <span className="current-page">{page}</span>
              <button
                className="icon-button page-button"
                disabled={page * pageSize >= data.total || loading}
                onClick={() => setPage((p) => p + 1)}
                aria-label={t.next}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
        )}
      </section>
    )
  );
}
