import { useState } from "react";
import { AuthorPortrait } from "./AuthorPortrait";
import { Cover } from "./BookCover";
import { useI18n } from "./LanguageProvider";
import { type groupAuthors } from "./authors";
import { labels, type Book } from "./books";

export type AuthorGroup = ReturnType<typeof groupAuthors<Book>>[number];

function AuthorNameEditor({
  author,
  onSave,
}: {
  author: { name: string; sortName: string; lookupName: string };
  onSave: (name: string, sort: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(author.name),
    [sort, setSort] = useState(author.sortName),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="author-name-editor">
      <summary>{t("Name and sorting")}</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            await onSave(name.trim(), sort.trim());
            setMessage(t("Name saved."));
          } catch (error) {
            setMessage((error as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>{t("Display name")} <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
          />
        </label>
        <label>{t("Surname sort key")} <input
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            required
            maxLength={200}
          />
        </label>
        <button
          className="primary"
          disabled={busy || !name.trim() || !sort.trim()}
        >
          {busy ? t("Saving…") : t("Save")}
        </button>
        <p className="hint">{t("Catalog name:")} {author.lookupName}{t(". You can correct the suggested order for compound surnames.")} </p>
        <p role="status">{t(message)}</p>
      </form>
    </details>
  );
}

export function AuthorsView({
  authors,
  routeAuthor,
  loading,
  error,
  onRetry,
  onOpen,
  onAdd,
  onSaveName,
}: {
  authors: AuthorGroup[];
  routeAuthor: string;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onOpen: (book: Book) => void;
  onAdd: () => void;
  onSaveName: (author: AuthorGroup, displayName: string, sortName: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const currentAuthor = authors.find((author) => author.key === routeAuthor);
  return (
    <section className="authors-section" aria-label={t("Authors")}>
      {routeAuthor && (
        <a className="back-link" href="#autores">{t("← All authors")} </a>
      )}
      <div className="authors-heading">
        {currentAuthor && (
          <AuthorPortrait
            name={currentAuthor.lookupName}
            displayName={currentAuthor.name}
            savedPortrait={currentAuthor.portrait}
            bookIds={currentAuthor.books.map((book) => book.id!)}
            large
          />
        )}
        <div>
          <p className="section-kicker">{t("MY LIBRARY")}</p>
          <h1>
            {currentAuthor
              ? currentAuthor.name
              : routeAuthor && !loading
                ? t("Author not found")
                : t("Authors")}
          </h1>
        </div>
        {!loading && <span>
          {currentAuthor ? currentAuthor.books.length : authors.length}{" "}
          {currentAuthor
            ? currentAuthor.books.length === 1
              ? t("book in your library")
              : t("books in your library")
            : authors.length === 1
              ? t("author")
              : t("authors")}
        </span>}
      </div>
      {currentAuthor && (
        <AuthorNameEditor
          key={currentAuthor.key}
          author={currentAuthor}
          onSave={(displayName, sortName) => onSaveName(currentAuthor, displayName, sortName)}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {t(error)}{" "}
          <button onClick={onRetry}>{t("Reload")}</button>
        </p>
      )}
      {loading ? null : currentAuthor ? (
        <>
          <div
            className="author-tabs"
            role="tablist"
            aria-label={t("Author content")}
          >
            <button
              id="author-books-tab"
              role="tab"
              aria-selected="true"
              aria-controls="author-books"
            >{t("Books")} <span>{currentAuthor.books.length}</span>
            </button>
          </div>
          <div
            id="author-books"
            role="tabpanel"
            aria-labelledby="author-books-tab"
            className="author-books"
          >
            {currentAuthor.books.map((book) => (
              <button
                className="author-book"
                key={book.id}
                onClick={() => onOpen(book)}
                aria-label={t("Open {title}", { title: book.title })}
              >
                <Cover book={book} />
                <div>
                  <h2>{book.title}</h2>
                  <p>{book.publisher || t("Publisher not specified")}</p>
                  <span className="book-status">
                    {t(labels[book.status ?? "pending"])}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </>
      ) : routeAuthor ? (
        <p className="authors-empty">{t("This author no longer has any saved books.")}{" "}
          <a href="#autores">{t("Back to Authors")}</a>
        </p>
      ) : authors.length ? (
        <div className="authors-grid">
          {authors.map((author) => (
            <a
              className="author-card"
              key={author.key}
              href={`#autores/${encodeURIComponent(author.key)}`}
            >
              <AuthorPortrait
                name={author.lookupName}
                displayName={author.name}
                savedPortrait={author.portrait}
                bookIds={author.books.map((book) => book.id!)}
              />
              <div>
                <h2>{author.name}</h2>
                <p>
                  {author.books.length}{" "}
                  {author.books.length === 1 ? t("book") : t("books")}
                </p>
              </div>
              <span className="author-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          ))}
        </div>
      ) : (
        <div className="authors-empty">
          <p>{t("Authors will appear here when you add books to your library.")} </p>
          <button className="primary" onClick={() => onAdd()}>{t("Add a book")} </button>
        </div>
      )}
    </section>
  );
}
