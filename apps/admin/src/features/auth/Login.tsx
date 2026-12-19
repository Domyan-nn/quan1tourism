import { api, uiMessage } from "@quan1/api-client";
import type { User } from "@quan1/contracts";
import { ArrowRight, Globe2, Headphones, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Brand, Cover } from "../../shared/components";
import { type UiLocale } from "../../shared/i18n";

export function Login({
  onLogin,
  initialError,
  locale,
  setLocale,
}: {
  onLogin: (u: User) => void;
  initialError: string;
  locale: UiLocale;
  setLocale: (l: UiLocale) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  async function submit(e?: FormEvent, demo = false) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(
        await api<User>("/admin/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: demo ? "admin@quan1.local" : email,
            password: demo ? "Quan1Demo!2026" : password,
          }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const vi = locale === "vi";
  return (
    <div className="login-page">
      <section className="login-story">
        <Brand vi={locale === "vi"} />
        <div className="login-story-content">
          <span className="login-kicker">SAIGON, ONE STORY AT A TIME</span>
          <h1>
            {vi ? (
              <>
                Những câu chuyện
                <br />
                bắt đầu từ <em>bạn.</em>
              </>
            ) : (
              <>
                Great stories
                <br />
                begin with <em>you.</em>
              </>
            )}
          </h1>
          <p>
            {vi
              ? "Một không gian để gìn giữ di sản, kết nối văn hóa và mang Sài Gòn đến gần hơn với mỗi du khách."
              : "A space to preserve heritage, connect cultures and bring Saigon closer to every visitor."}
          </p>
          <div className="login-illustration">
            <Cover poi={{ cover: 1, image_id: null, name: "Sài Gòn" }} large />
            <Cover poi={{ cover: 0, image_id: null, name: "Sài Gòn" }} large />
            <Cover poi={{ cover: 3, image_id: null, name: "Sài Gòn" }} large />
          </div>
        </div>
        <small>
          {vi
            ? "QUẬN 1 TOURISM · KHÔNG GIAN NỘI DUNG"
            : "DISTRICT 1 TOURISM · CONTENT STUDIO"}
        </small>
      </section>
      <section className="login-form-wrap">
        <button
          className="locale-button login-language"
          onClick={() => setLocale(vi ? "en" : "vi")}
        >
          <Globe2 size={16} />
          {vi ? "English" : "Tiếng Việt"}
        </button>
        <form className="login-form" onSubmit={(e) => submit(e)}>
          <div className="login-icon">
            <Headphones size={26} />
          </div>
          <h2>{vi ? "Chào mừng trở lại" : "Welcome back"}</h2>
          <p>
            {vi
              ? "Đăng nhập để tiếp tục chăm chút những câu chuyện."
              : "Sign in to keep your stories moving."}
          </p>
          <label className="field-label">
            Email
            <input
              className="input"
              autoComplete="username"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ban@example.com"
            />
          </label>
          <label className="field-label">
            {vi ? "Mật khẩu" : "Password"}
            <input
              className="input"
              autoComplete="current-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={vi ? "Nhập mật khẩu của bạn" : "Your password"}
            />
          </label>
          {error && (
            <div className="notice error" role="alert">
              {uiMessage(error, locale)}
            </div>
          )}
          <button className="button primary full-width" disabled={busy}>
            {busy
              ? vi
                ? "Đang đăng nhập…"
                : "Signing in…"
              : vi
                ? "Đăng nhập"
                : "Sign in"}
            <ArrowRight size={17} />
          </button>
          <div className="login-divider">
            <span>
              {vi ? "KHÔNG GIAN THỬ NGHIỆM LOCAL" : "LOCAL DEMO WORKSPACE"}
            </span>
          </div>
          <button
            type="button"
            className="button secondary full-width"
            disabled={busy}
            onClick={() => submit(undefined, true)}
          >
            <Sparkles size={16} />
            {vi ? "Trải nghiệm tài khoản demo" : "Explore the demo workspace"}
          </button>
          <small className="login-footnote">
            {vi
              ? "Tài khoản demo chỉ có sau khi chạy seed local. Dữ liệu được gắn nhãn mẫu, không tự động công khai."
              : "Run the local seed first. Sample content is labeled and never published automatically."}
          </small>
        </form>
        <span className="login-copyright">
          © Saigon Stories ·{" "}
          {vi ? "Lắng nghe. Khám phá. Kết nối." : "Listen. Explore. Connect."}
        </span>
      </section>
    </div>
  );
}
