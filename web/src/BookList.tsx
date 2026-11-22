import { Dropdown } from "./Dropdown";
import { useI18n } from "./LanguageProvider";
import { displayAuthor } from "./authors";
import { useState } from "react";
import { Cover } from "./BookCover";
import {
  labels,
  selectBooks,
  type Book,
  type Status,
  type BookSort,
} from "./books";
const views = {
  table: "Table",
  cards: "Covers",
  compact: "Compact",
} as const;
type View = keyof typeof views;
export function BookList({
  books,
  loading,
  error,
  onRetry,
  onOpen,
  onAdd,
}: {
  books: Book[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onOpen: (book: Book) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const [view, setView] = useState<View>(() => {
    try {
      const saved = localStorage.getItem("antibiblioteca.list-view");
      return saved && Object.hasOwn(views, saved) ? (saved as View) : "table";
    } catch {
      return "table";
    }
  });
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status | "all">("all");
  const [sort, setSort] = useState<BookSort>("author");
  const selected = selectBooks(books, query, status, sort);
  function chooseView(value: View) {
    setView(value);
    try {
      localStorage.setItem("antibiblioteca.list-view", value);
    } catch {
      /* Session selection remains usable. */
    }
  }
  return (
    <section className="book-list-section" aria-label={t("Book list")}>
      <div className="list-heading">
        <h1>{t("List")}</h1>
        <div
          className="view-switch"
          role="group"
          aria-label={t("Book view")}
        >
          {Object.entries(views).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              onClick={() => chooseView(key as View)}
            >
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      <div className="list-tools">
        <label className="list-search">{t("Search")} <input
            type="search"
            placeholder={t("Title, author or publisher")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>{t("Reading status")} <Dropdown aria-label={t("Reading status")}
            value={status}
            onChange={(e) => setStatus(e.target.value as Status | "all")}
          >
            <option value="all">{t("All")}</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {t(label)}
              </option>
            ))}
          </Dropdown>
        </label>
        <label>{t("Sort by")} <Dropdown aria-label={t("Sort by")}
            value={sort}
            onChange={(e) => setSort(e.target.value as BookSort)}
          >
            <option value="recent">{t("Recently added")}</option>
            <option value="title">{t("Title")}</option>
            <option value="author">{t("Author surname (A–Z)")}</option>
            <option value="pages">{t("Page count")}</option>
          </Dropdown>
        </label>
      </div>
      {!loading && <p className="list-count" role="status">
        {t("{count} of {total} books", { count: selected.length, total: books.length })}
      </p>}
      {error && (
        <p className="error" role="alert">
          {t(error)} <button onClick={onRetry}>{t("Reload")}</button>
        </p>
      )}
      {!loading && !books.length ? (
        <div className="authors-empty">
          <p>{t("Your library is empty.")}</p>
          <button className="primary" onClick={onAdd}>{t("Add a book")} </button>
        </div>
      ) : !loading && !selected.length ? (
        <div className="authors-empty">
          <p>{t("No books match these filters.")}</p>
          <button
            className="add-button"
            onClick={() => {
              setQuery("");
              setStatus("all");
            }}
          >{t("Clear filters")} </button>
        </div>
      ) : view === "table" ? (
        <div
          className="table-scroll"
          role="region"
          aria-label={t("Book table")}
          tabIndex={0}
        >
          <table className="books-table">
            <thead>
              <tr>
                <th scope="col">{t("Book")}</th>
                <th scope="col">{t("Author")}</th>
                <th scope="col">{t("Publisher")}</th>
                <th scope="col">{t("Reading status")}</th>
                <th scope="col" className="numeric">{t("Pages")} </th>
              </tr>
            </thead>
            <tbody>
              {selected.map((book) => (
                <tr key={book.id}>
                  <td>
                    <button className="table-book" onClick={() => onOpen(book)}>
                      <Cover book={book} />
                      <span>{book.title}</span>
                    </button>
                  </td>
                  <td>{displayAuthor(book)}</td>
                  <td>{book.publisher || "—"}</td>
                  <td>
                    <span className="book-status">
                      {t(labels[book.status ?? "pending"])}
                    </span>
                  </td>
                  <td className="numeric">{book.number_of_pages ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view === "cards" ? (
        <div className="list-cards">
          {selected.map((book) => (
            <button
              className="list-cover-card"
              key={book.id}
              onClick={() => onOpen(book)}
              aria-label={t("Open {title}", { title: book.title })}
            >
              <div className="list-cover-stage">
                <Cover book={book} />
              </div>
              <h2>{book.title}</h2>
              <p>{displayAuthor(book)}</p>
              <span className="book-status">
                {t(labels[book.status ?? "pending"])}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <ul className="compact-books">
          {selected.map((book) => (
            <li key={book.id}>
              <button onClick={() => onOpen(book)}>
                <span className="compact-title">
                  <strong>{book.title}</strong>
                  <span>{displayAuthor(book)}</span>
                </span>
                <span className="compact-publisher">
                  {book.publisher || "—"}
                </span>
                <span className="book-status">
                  {t(labels[book.status ?? "pending"])}
                </span>
                <span className="compact-pages">
                  {book.number_of_pages ? t("{count} pp.", { count: book.number_of_pages }) : "—"}
                </span>
                <span aria-hidden="true">↗</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
