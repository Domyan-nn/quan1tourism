import { getCategoryLabel } from "@quan1/contracts";
import { ArrowRight, Tags, Trash2 } from "lucide-react";
import { Loading } from "../shared/components";
import type { AppState } from "./useAdminController";
export function AdminCategories({
  categories,
  loading,
  locale,
  navigate,
  setCategory,
  setCategoryDialog,
  setCategoryEditing,
  setCategoryError,
  setCategoryName,
  setCategoryNameVi,
  setDeleteTarget,
  t,
  user,
  view,
}: Pick<
  AppState,
  | "categories"
  | "loading"
  | "locale"
  | "navigate"
  | "setCategory"
  | "setCategoryDialog"
  | "setCategoryEditing"
  | "setCategoryError"
  | "setCategoryName"
  | "setCategoryNameVi"
  | "setDeleteTarget"
  | "t"
  | "user"
  | "view"
> & { user: NonNullable<AppState["user"]> }) {
  return (
    view === "categories" &&
    (loading ? (
      <Loading text={t.loading} />
    ) : (
      <div className="categories-grid">
        {categories.map((c) => (
          <article className={`category-card ${c.color}`} key={c.id}>
            <span className="category-icon">
              <Tags size={23} />
            </span>
            <h2>{getCategoryLabel(c, locale)}</h2>
            {!c.name_vi?.trim() && (
              <p className="notice">{t.categoryMissingVi}</p>
            )}
            <p>
              {c.count} {t.results}
            </p>
            <div>
              <button
                className="text-button"
                onClick={() => {
                  navigate("places");
                  setCategory(c.id);
                }}
              >
                {t.managePlaces}
                <ArrowRight size={16} />
              </button>
              {user.role === "admin" && (
                <button
                  className="text-button"
                  onClick={() => {
                    setCategoryEditing(c);
                    setCategoryName(c.name);
                    setCategoryNameVi(c.name_vi ?? "");
                    setCategoryError("");
                    setCategoryDialog(true);
                  }}
                >
                  {t.editCategory}
                </button>
              )}
              {user.role === "admin" && (
                <button
                  className="icon-button"
                  disabled={c.count > 0}
                  onClick={() => {
                    setCategoryError("");
                    setDeleteTarget(c);
                  }}
                  aria-label={`${t.delete}: ${getCategoryLabel(c, locale)}`}
                  title={
                    c.count > 0
                      ? locale === "vi"
                        ? "Chỉ xóa được danh mục trống"
                        : "Only empty categories can be deleted"
                      : t.delete
                  }
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    ))
  );
}
