import { useI18n } from "./LanguageProvider";
import { displayAuthor } from "./authors";
import { useState, useEffect } from "react";
import type { Book } from "./books";
export function Cover({ book }: { book: Book }) {
  const { t } = useI18n();
  const [broken, setBroken] = useState(false);
  const imageUrl = book.cover_url || (book.cover_id ? `https://covers.openlibrary.org/b/id/${book.cover_id}-M.jpg?default=false` : null);
  useEffect(() => setBroken(false), [imageUrl]);
  return (
    <div className="cover">
      {imageUrl && !broken ? (
        <img
          src={imageUrl}
          alt={t("Cover of {title}", { title: book.title })}
          onError={() => setBroken(true)}
        />
      ) : (
        <div className="paper-cover">
          <span>{t("MY ANTILIBRARY")}</span>
          <strong>{book.title}</strong>
          <small>{displayAuthor(book)}</small>
        </div>
      )}
    </div>
  );
}
