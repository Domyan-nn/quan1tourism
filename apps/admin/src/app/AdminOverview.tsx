import { getCategoryLabel } from "@quan1/contracts";
import {
  ArrowRight,
  BookOpen,
  FileCheck2,
  Headphones,
  Sparkles,
} from "lucide-react";
import { Badge, Cover, Loading } from "../shared/components";
import type { AppState } from "./useAdminController";
import { type View } from "./useAdminController";
export function AdminOverview({
  categoryFor,
  data,
  loading,
  locale,
  navigate,
  openEditor,
  summary,
  t,
  view,
}: Pick<
  AppState,
  | "categoryFor"
  | "data"
  | "loading"
  | "locale"
  | "navigate"
  | "openEditor"
  | "summary"
  | "t"
  | "view"
>) {
  return (
    view === "overview" && (
      <div className="overview-layout">
        <section className="panel task-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">WORKSPACE</span>
              <h2>{t.attention}</h2>
            </div>
            <Sparkles size={21} />
          </div>
          {[
            {
              n: summary.total - summary.translations_ready,
              text: t.translateTask,
              icon: BookOpen,
              v: "languages" as View,
            },
            {
              n: summary.total - summary.tts_ready,
              text: t.audioTask,
              icon: Headphones,
              v: "languages" as View,
            },
            {
              n: summary.in_review,
              text: t.reviewTask,
              icon: FileCheck2,
              v: "review" as View,
            },
          ].map(({ n, text, icon: Icon, v }) => (
            <button className="task" key={text} onClick={() => navigate(v)}>
              <span className="task-icon">
                <Icon size={19} />
              </span>
              <span>
                <strong>
                  {n} {text}
                </strong>
                <small>
                  {locale === "vi"
                    ? "Xem và tiếp tục hoàn thiện nội dung"
                    : "Review and complete your content"}
                </small>
              </span>
              <ArrowRight size={17} />
            </button>
          ))}
        </section>
        <section className="panel recent-panel">
          <div className="panel-heading">
            <h2>{t.recent}</h2>
            <button className="text-button" onClick={() => navigate("places")}>
              {t.all}
              <ArrowRight size={15} />
            </button>
          </div>
          {loading ? (
            <Loading text={t.loading} />
          ) : (
            data.items.slice(0, 4).map((p) => (
              <button
                className="recent-place"
                onClick={() => openEditor(p)}
                key={p.id}
              >
                <Cover poi={p} />
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {getCategoryLabel(categoryFor(p.category_id), locale)}
                  </small>
                </div>
                <Badge status={p.status} t={t} />
              </button>
            ))
          )}
        </section>
      </div>
    )
  );
}
