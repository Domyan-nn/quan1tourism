import { uiMessage } from "@quan1/api-client";
import { getCategoryLabel } from "@quan1/contracts";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Globe2,
  Headphones,
  LogOut,
  MapPin,
  Menu,
  Plus,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { Login } from "../features/auth/Login";
import { LanguageManager } from "../features/languages/Languages";
import { Editor } from "../features/places/Editor";
import { Statistics } from "../features/statistics/Statistics";
import {
  JourneyInsights,
  OperationsInsights,
} from "../features/statistics/TourInsights";
import { TourManager } from "../features/tours/Tours";
import { Brand, Dialog, Loading } from "../shared/components";
import { type UiLocale } from "../shared/i18n";
import { AdminCategories } from "./AdminCategories";
import { AdminOverview } from "./AdminOverview";
import { AdminPlaces } from "./AdminPlaces";
import { nav, useAdminController } from "./useAdminController";
export function App() {
  const {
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
  } = useAdminController();
  if (checking)
    return (
      <div className="auth-loading">
        <Brand vi={locale === "vi"} />
        <Loading text={t.loading} />
      </div>
    );
  if (!user)
    return (
      <Login
        onLogin={setUser}
        initialError={authError}
        locale={locale}
        setLocale={setLocale}
      />
    );
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        {t.goTo}
      </a>
      {menu && (
        <button
          className="mobile-scrim"
          aria-label={t.close}
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        className={`sidebar ${menu ? "is-open" : ""}`}
        aria-label="Điều hướng chính"
      >
        <div className="sidebar-brand">
          <Brand vi={locale === "vi"} />
          <button
            className="icon-button mobile-close"
            onClick={() => setMenu(false)}
            aria-label={t.close}
          >
            <X />
          </button>
        </div>
        <div className="workspace-card">
          <div className="workspace-icon">
            <MapPin size={18} />
          </div>
          <div>
            <strong>Quận 1 Tourism</strong>
            <small>
              {locale === "vi" ? "Không gian nội dung" : "Content workspace"}
            </small>
          </div>
          <ChevronDown size={15} />
        </div>
        <div className="nav-label">{t.manage}</div>
        <nav>
          {nav.map(({ id, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${view === id ? "active" : ""}`}
              aria-current={view === id ? "page" : undefined}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              <span>{t[id]}</span>
              {id === "review" && summary.in_review > 0 && (
                <span className="nav-count">{summary.in_review}</span>
              )}
              {view === id && <i />}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <div className="little-stars">✧</div>
          <strong>
            {locale === "vi"
              ? "Mỗi nơi, một câu chuyện."
              : "Every place has a story."}
          </strong>
          <p>
            {locale === "vi"
              ? "Cùng đưa vẻ đẹp Quận 1 đến gần hơn với mọi người."
              : "Bring the beauty of District 1 closer to everyone."}
          </p>
          <a href="http://127.0.0.1:5174" target="_blank" rel="noreferrer">
            {t.openWeb}
            <ArrowUpRight size={15} />
          </a>
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setHelp(true)}>
            <CircleHelp size={19} />
            {t.help}
            <ArrowUpRight size={15} />
          </button>
          <button className="nav-item" onClick={() => setSettings(true)}>
            <Settings2 size={19} />
            {t.settings}
          </button>
          <div className="profile">
            <span className="avatar">
              {user.name
                .split(" ")
                .map((n) => n[0])
                .slice(-2)
                .join("")}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>{t[user.role]}</small>
            </div>
            <button
              className="icon-button"
              onClick={logout}
              aria-label={t.logout}
              title={t.logout}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMenu(true)}
              aria-label="Mở menu"
            >
              <Menu size={22} />
            </button>
            <span>{t.workspace}</span>
            <ChevronRight size={14} />
            <strong>{t[view]}</strong>
          </div>
          <div className="topbar-actions">
            <span className={`connection ${online ? "" : "disconnected"}`}>
              <i />
              {online ? t.connected : "Offline"}
            </span>
            <button
              className="locale-button"
              onClick={() => setLocale(locale === "vi" ? "en" : "vi")}
              aria-label={t.uiLanguage}
            >
              <Globe2 size={16} />
              {locale === "vi" ? "Tiếng Việt" : "English"}
              <ChevronDown size={13} />
            </button>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              onClick={() => setHelp(true)}
              aria-label={t.help}
            >
              <CircleHelp size={20} />
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {routeId ? (
            editing && !editorLoading && catalogsLoaded ? (
              <Editor
                key={editorKey}
                initial={editing}
                initialPreview={previewing}
                categories={categories}
                languages={languages}
                user={user}
                locale={locale}
                navigationGuard={route.guard}
                onPersisted={persisted}
                onClose={closeEditor}
                onSaved={notify}
              />
            ) : (
              <div className="editor-route-loading">
                <button className="button secondary" onClick={closeEditor}>
                  {locale === "vi" ? "Quay lại danh sách" : "Back to list"}
                </button>
                {editorError || error ? (
                  <div>
                    <p className="notice error" role="alert">
                      {uiMessage(editorError || error, locale)}
                    </p>
                    <button
                      className="button secondary"
                      onClick={() => {
                        setEditorRetry((n) => n + 1);
                        setRefresh((n) => n + 1);
                      }}
                    >
                      {t.retry}
                    </button>
                  </div>
                ) : (
                  <Loading text={t.loading} />
                )}
              </div>
            )
          ) : (
            <>
              {!online && (
                <div className="notice warning" role="status">
                  {t.offline}
                </div>
              )}
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    <span />
                    {t.district}
                  </div>
                  <h1>{title}</h1>
                  <p>{subtitle}</p>
                </div>
                {view !== "categories" &&
                  view !== "tours" &&
                  user.role === "admin" && (
                    <button
                      className="button primary"
                      onClick={() => openEditor("new")}
                    >
                      <Plus size={19} />
                      {t.add}
                    </button>
                  )}
                {view === "categories" && (
                  <button
                    className="button primary"
                    onClick={() => {
                      setCategoryError("");
                      setCategoryEditing(null);
                      setCategoryName("");
                      setCategoryNameVi("");
                      setCategoryDialog(true);
                    }}
                  >
                    <Plus size={18} />
                    {t.addCategory}
                  </button>
                )}
              </div>
              {(view === "places" || view === "overview") && (
                <div className="stats">
                  {stats.map(({ label, value, icon: Icon, color, caption }) => (
                    <div className="stat-card" key={label}>
                      <div className="stat-top">
                        <span>{label}</span>
                        <div className={`stat-icon ${color}`}>
                          <Icon size={18} />
                        </div>
                      </div>
                      <strong>
                        {loading ? "—" : value.toString().padStart(2, "0")}
                      </strong>
                      <small>{caption}</small>
                    </div>
                  ))}
                </div>
              )}
              {error && (
                <div className="notice error" role="alert">
                  <span>{uiMessage(error, locale)}</span>
                  <button
                    className="button small"
                    onClick={() => setRefresh((x) => x + 1)}
                  >
                    {t.retry}
                  </button>
                </div>
              )}
              {view === "overview" && user.role === "admin" && (
                <>
                  <Statistics locale={locale} />
                  <JourneyInsights locale={locale} />
                  <OperationsInsights locale={locale} />
                </>
              )}
              <AdminOverview
                categoryFor={categoryFor}
                data={data}
                loading={loading}
                locale={locale}
                navigate={navigate}
                openEditor={openEditor}
                summary={summary}
                t={t}
                view={view}
              />
              {view === "languages" && (
                <LanguageManager
                  languages={languages}
                  locale={locale}
                  canEdit={user.role === "admin"}
                  onSaved={notify}
                />
              )}
              {view === "tours" && (
                <TourManager
                  locale={locale}
                  canEdit={user.role === "admin"}
                  navigationGuard={route.guard}
                />
              )}
              <AdminPlaces
                categories={categories}
                category={category}
                categoryFor={categoryFor}
                clearFilters={clearFilters}
                data={data}
                enabledLanguages={enabledLanguages}
                languageCodes={languageCodes}
                layout={layout}
                loading={loading}
                locale={locale}
                narrow={narrow}
                openEditor={openEditor}
                page={page}
                pageSize={pageSize}
                query={query}
                setCategory={setCategory}
                setLayout={setLayout}
                setPage={setPage}
                setPageSize={setPageSize}
                setQuery={setQuery}
                setSort={setSort}
                setStatus={setStatus}
                sort={sort}
                status={status}
                summary={summary}
                t={t}
                user={user}
                view={view}
              />
              <AdminCategories
                categories={categories}
                loading={loading}
                locale={locale}
                navigate={navigate}
                setCategory={setCategory}
                setCategoryDialog={setCategoryDialog}
                setCategoryEditing={setCategoryEditing}
                setCategoryError={setCategoryError}
                setCategoryName={setCategoryName}
                setCategoryNameVi={setCategoryNameVi}
                setDeleteTarget={setDeleteTarget}
                t={t}
                user={user}
                view={view}
              />
              <div className="guide-banner">
                <span className="guide-icon">
                  <BookOpen size={23} />
                </span>
                <div>
                  <strong>{t.guideTitle}</strong>
                  <p>{t.guideDesc}</p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => setHelp(true)}
                >
                  {t.seeGuide}
                  <ArrowRight size={15} />
                </button>
              </div>
              <footer className="page-footer">
                <span>
                  © {new Date().getFullYear()} Saigon Stories <i>•</i>{" "}
                  {locale === "vi"
                    ? "Chăm chút từng trải nghiệm"
                    : "Made for meaningful experiences"}
                </span>
                <span>{date.format(new Date())}</span>
              </footer>
            </>
          )}
        </main>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCheck size={19} />
          <span>{uiMessage(toast, locale, "success")}</span>
          <button onClick={() => setToast("")} aria-label={t.close}>
            <X size={15} />
          </button>
        </div>
      )}
      {help && (
        <Dialog locale={locale} title={t.help} onClose={() => setHelp(false)}>
          <div className="dialog-content help-content">
            <div className="help-lead">
              <span>
                <Headphones size={26} />
              </span>
              <p>{t.helpIntro}</p>
            </div>
            {[1, 2, 3, 4].map((n) => (
              <div className="help-step" key={n}>
                <span>{n.toString().padStart(2, "0")}</span>
                <div>
                  <h3>{t[`step${n}` as keyof typeof t]}</h3>
                  <p>{t[`step${n}desc` as keyof typeof t]}</p>
                </div>
              </div>
            ))}
            <div className="notice info">
              <ShieldCheck size={20} />
              <p>
                {locale === "vi"
                  ? "Biên tập viên gửi duyệt. Người duyệt có thể yêu cầu sửa. Quản trị viên kiểm tra, xác nhận và xuất bản. Du khách chỉ nhìn thấy bản đã xuất bản."
                  : "Editors submit drafts. Reviewers can request changes. Administrators check, confirm and publish. Visitors only see published versions."}
              </p>
            </div>
            <button
              className="button primary full-width"
              onClick={() => setHelp(false)}
            >
              {locale === "vi"
                ? "Đã hiểu, bắt đầu thôi"
                : "Got it, let’s get started"}
              <ArrowRight size={17} />
            </button>
          </div>
        </Dialog>
      )}
      {settings && (
        <Dialog
          locale={locale}
          title={t.custom}
          onClose={() => setSettings(false)}
        >
          <div className="dialog-content">
            <label className="preference">
              <span>
                <strong>{t.textSize}</strong>
                <small>{t.textSizeDesc}</small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={large}
                onChange={(e) => setLarge(e.target.checked)}
              />
            </label>
            <label className="preference">
              <strong>{t.uiLanguage}</strong>
              <select
                className="input"
                value={locale}
                onChange={(e) => setLocale(e.target.value as UiLocale)}
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
              </select>
            </label>
            <p className="muted text-small">{t.settingsSaved}</p>
          </div>
        </Dialog>
      )}
      {categoryDialog && (
        <Dialog
          locale={locale}
          title={categoryEditing ? t.editCategory : t.addCategory}
          onClose={() => {
            if (!categoryBusy) {
              setCategoryDialog(false);
              setCategoryEditing(null);
              setCategoryName("");
              setCategoryNameVi("");
            }
          }}
        >
          <form className="dialog-content" onSubmit={createCategory}>
            <label className="field-label">
              {t.categoryNameEn}
              <input
                className="input"
                autoFocus
                required
                maxLength={100}
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                lang="en"
                placeholder="e.g. Local food"
              />
            </label>
            <label className="field-label">
              {t.categoryNameVi}
              <input
                className="input"
                required
                maxLength={100}
                lang="vi"
                value={categoryNameVi}
                onChange={(e) => setCategoryNameVi(e.target.value)}
                placeholder="Ví dụ: Ẩm thực địa phương"
              />
            </label>
            {categoryError && (
              <div className="notice error" role="alert">
                {uiMessage(categoryError, locale)}
              </div>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setCategoryDialog(false);
                  setCategoryEditing(null);
                  setCategoryName("");
                  setCategoryNameVi("");
                }}
                disabled={categoryBusy}
              >
                {t.cancel}
              </button>
              <button
                className="button primary"
                disabled={
                  categoryBusy || !categoryName.trim() || !categoryNameVi.trim()
                }
              >
                {categoryBusy
                  ? t.saving
                  : categoryEditing
                    ? locale === "vi"
                      ? "Lưu danh mục"
                      : "Save category"
                    : t.create}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {deleteTarget && (
        <Dialog
          locale={locale}
          title={t.delete}
          onClose={() => {
            if (!categoryBusy) setDeleteTarget(null);
          }}
        >
          <div className="dialog-content">
            <p>
              {locale === "vi"
                ? `Xóa danh mục trống “${getCategoryLabel(deleteTarget, locale)}”?`
                : `Delete the empty category “${getCategoryLabel(deleteTarget, locale)}”?`}
            </p>
            {categoryError && (
              <div className="notice error" role="alert">
                {uiMessage(categoryError, locale)}
              </div>
            )}
            <div className="dialog-actions">
              <button
                className="button secondary"
                disabled={categoryBusy}
                onClick={() => setDeleteTarget(null)}
              >
                {t.cancel}
              </button>
              <button
                className="button danger"
                disabled={categoryBusy}
                onClick={deleteCategory}
              >
                {t.delete}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
