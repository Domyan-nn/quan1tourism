import { SpeechPlayer } from "@quan1/api-client";
import { MapPin } from "lucide-react";
import { Cover, Dialog } from "../../shared/components";
import type { EditorState } from "./usePlaceEditor";
export function PlacePreviewDialog({
  form,
  imagePreview,
  lang,
  languageCodes,
  languageName,
  languages,
  locale,
  preview,
  setLang,
  setPreview,
  translation,
  vi,
}: Pick<
  EditorState,
  | "form"
  | "imagePreview"
  | "lang"
  | "languageCodes"
  | "languageName"
  | "languages"
  | "locale"
  | "preview"
  | "setLang"
  | "setPreview"
  | "translation"
  | "vi"
>) {
  return (
    preview && (
      <Dialog
        locale={locale}
        title={vi ? "Bản xem trước · Chưa công khai" : "Preview · Private"}
        onClose={() => setPreview(false)}
      >
        <div className="visitor-preview">
          {imagePreview ? (
            <img
              className="staged-image large"
              src={imagePreview}
              alt={form.name}
            />
          ) : (
            <Cover poi={form} large />
          )}
          <div className="language-tabs">
            {languageCodes.map((l) => (
              <button
                className={lang === l ? "active" : ""}
                key={l}
                onClick={() => setLang(l)}
              >
                {languageName(l)}
              </button>
            ))}
          </div>
          <h2
            lang={lang}
            dir={languages.find((l) => l.code === lang)?.direction}
          >
            {translation(lang).title || form.name}
          </h2>
          <p className="muted">
            <MapPin size={14} />
            {form.address}
          </p>
          <p>{form.short_description}</p>
          <SpeechPlayer
            key={lang}
            text={translation(lang).text}
            speechLocale={
              languages.find((language) => language.code === lang)
                ?.speech_locale ?? lang
            }
            uiLocale={locale}
          />
          <p
            className="narration-text"
            lang={lang}
            dir={languages.find((l) => l.code === lang)?.direction}
          >
            {translation(lang).text ||
              (vi
                ? "Chưa có thuyết minh cho ngôn ngữ này."
                : "No narration in this language yet.")}
          </p>
        </div>
      </Dialog>
    )
  );
}
