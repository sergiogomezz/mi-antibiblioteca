import { useI18n } from "./LanguageProvider";
import { useState } from "react";
import { displayAuthor } from "./authors";
import { amazonSearchUrl } from "./amazon";
import { Cover } from "./BookCover";
import { selectBooks, type Book } from "./books";

export function Wishlist({ books, loading, busy, error, notice, onRetry, onAdd, onOpen, onAcquire }: {
  books: Book[];
  loading: boolean;
  busy: string | null;
  error: string;
  notice: string;
  onRetry: () => void;
  onAdd: () => void;
  onOpen: (book: Book) => void;
  onAcquire: (book: Book) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const visible = selectBooks(books, query, "all", "author");
  return (
    <section className="wishlist-section" aria-label={t("Wishlist")}>
      <div className="list-heading">
        <div>
          <h1>{t("Wishlist")}</h1>
          <p className="hint">{t("Books you want to read but do not own yet.")}</p>
        </div>
        <button className="primary" onClick={onAdd}>{t("＋ Add to wishlist")}</button>
      </div>
      {books.length > 0 && <label className="list-search wishlist-search">{t("Search wishlist")} <input type="search" placeholder={t("Title, author or publisher")} value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </label>}
      {!loading && <p className="list-count" role="status">{t("{count} {unit}", { count: visible.length, unit: t(visible.length === 1 ? "book" : "books") })}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{t(error)} <button onClick={onRetry}>{t("Reload")}</button></p>}
      {!loading && !books.length ? <div className="authors-empty">
        <p>{t("Your wishlist is empty.")}</p>
        <p className="hint">{t("Save books you would like to own. Move them to your library when you get them.")}</p>
        <button className="add-button" onClick={onAdd}>{t("Find a book")}</button>
      </div> : !loading && !visible.length ? <div className="authors-empty">
        <p>{t("No wishlist books match this search.")}</p>
        <button className="add-button" onClick={() => setQuery("")}>{t("Clear search")}</button>
      </div> : <div className="wishlist-grid">
        {visible.map((book) => <article className="wishlist-card" key={book.id}>
          <button className="wishlist-book" onClick={() => onOpen(book)} aria-label={t("Open {title}", { title: book.title })}>
            <Cover book={book} />
            <span className="wishlist-book-info"><strong>{book.title}</strong>
              <span>{displayAuthor(book)}</span>
              {book.publisher && <small>{book.publisher}</small>}
              {book.language && <small>{book.language === "spa" ? t("Spanish") : t("English")}</small>}
            </span>
          </button>
          <div className="wishlist-card-actions">
            <a href={book.amazon_url || amazonSearchUrl({ ...book, author: displayAuthor(book) })}
              target="_blank" rel="noopener noreferrer">{book.amazon_url ? t("View on Amazon ↗") : t("Search Amazon ↗")}</a>
            <button className="add-button" disabled={busy !== null} onClick={() => onAcquire(book)}>
              {busy === book.source_id ? t("Saving…") : t("I have it now")}
            </button>
          </div>
        </article>)}
      </div>}
    </section>
  );
}
