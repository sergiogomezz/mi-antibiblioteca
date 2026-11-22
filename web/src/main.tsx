import { Dropdown, SuggestionInput } from "./Dropdown";
import { LanguageProvider, LanguagePicker, useI18n } from "./LanguageProvider";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { labels, selectBooks, splitLibrary, findExistingBook, catalogLink, type Book, type Status, type Ownership } from "./books";
import { Cover } from "./BookCover";
import { Wishlist } from "./Wishlist";
import { BookList } from "./BookList";
import { groupAuthors, authorInitials, displayAuthor, type Portrait } from "./authors";
import { binding } from "./spines";
import { BookDetail, type BookChanges } from "./BookDetail";

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const invalidField = Array.isArray(error.detail)
      ? error.detail[0]?.loc?.at(-1) : null;
    const validationMessage = invalidField === "isbn" ? "Enter a valid ISBN-10 or ISBN-13."
      : invalidField === "amazon_url" ? "Paste an HTTPS Amazon product link (containing /dp/ or /gp/product/)."
      : "We could not complete the operation.";
    throw new Error(typeof error.detail === "string" ? error.detail : validationMessage);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
function AuthorPortrait({
  name,
  bookIds,
  displayName,
  savedPortrait,
  large = false,
}: {
  name: string;
  bookIds: number[];
  displayName?: string;
  savedPortrait?: Portrait;
  large?: boolean;
}) {
  const { t } = useI18n();
  const [resolvedPortrait, setResolvedPortrait] = useState<Portrait | null>(null);
  const [broken, setBroken] = useState(false);
  const portrait = savedPortrait ?? resolvedPortrait;
  const ids = bookIds.slice(0, 3).join(",");
  useEffect(() => {
    let active = true;
    setResolvedPortrait(null);
    setBroken(false);
    if (savedPortrait) return;
    void (async () => {
      for (const id of ids.split(",").filter(Boolean)) {
        if (!active) return;
        try {
          const result = await api<Portrait | null>(
            `/authors/portrait?${new URLSearchParams({ book_id: id, name })}`,
          );
          if (result) {
            if (active) setResolvedPortrait(result);
            return;
          }
        } catch {
          /* A missing portrait should never block the author's books. */
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [name, ids, savedPortrait]);
  return (
    <span
      className={`author-portrait ${large ? "portrait-large" : ""}`}
      title={portrait && !broken ? t("Portrait: {source}", { source: t(portrait.source_label || "Open Library") }) : undefined}
    >
      {portrait && !broken ? (
        <img
          src={portrait.photo_url}
          style={{ objectPosition: portrait.object_position || "center 25%" }}
          alt={t("Portrait of {name}", { name: displayName || name })}
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="author-monogram" aria-hidden="true">
          {authorInitials(displayName || name)}
        </span>
      )}
      {large && portrait && !broken && (
        <a
          className="portrait-credit"
          href={portrait.source_url}
          target="_blank"
          rel="noreferrer"
        >
          {portrait.credit || t(portrait.source_label || "Open Library")} ↗
        </a>
      )}
    </span>
  );
}
function Bookshelf({
  books,
  onOpen,
  onAdd,
  loading,
}: {
  books: Book[];
  onOpen: (book: Book) => void;
  onAdd: () => void;
  loading: boolean;
}) {
  const { t } = useI18n();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const rows: Book[][] = [[]];
  let used = 0;
  for (const book of books) {
    const size = binding(book).width + 3;
    if (
      used + size > Math.max(80, width - 48) &&
      rows[rows.length - 1].length
    ) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(book);
    used += size;
  }
  while (rows.length < 3) rows.push([]);
  return (
    <div className="bookcase" ref={frame} aria-label={t("Bookshelf")}>
      {rows.map((row, index) => (
        <div className="shelf" key={index}>
          <div className="shelf-books">
            {row.map((book) => {
              const look = binding(book);
              const author = displayAuthor(book);
              const authorSize = Math.min(10, 95 / (Math.max(1, author.length) * 0.6));
              return (
                <button
                  key={book.id}
                  className={`spine ${look.width < 28 ? "thin-binding" : ""} spine-${look.style}`}
                  style={{
                    width: look.width,
                    height: look.height,
                    backgroundColor: look.colour,
                    color: look.ink,
                  }}
                  onClick={() => onOpen(book)}
                  aria-label={t("Open {title}, {author}", { title: book.title, author: displayAuthor(book) })}
                  title={`${book.title} · ${displayAuthor(book)} · ${book.number_of_pages ? t("{count} pages", { count: book.number_of_pages }) : t("Unknown page count")}`}
                >
                  <span className="spine-author" style={{
                    fontSize: authorSize,
                  }}>{author}</span>
                  <span
                    className="spine-title"
                    style={{
                      fontSize: Math.max(
                        9,
                        Math.min(
                          Math.min(16, look.width - 5),
                          (look.height - 75 - author.length * authorSize * 0.6) / (book.title.length * 0.55),
                        ),
                      ),
                    }}
                  >
                    {book.title}
                  </span>
                  <span className="spine-mark" aria-hidden="true">
                    {look.publisher || "·"}
                  </span>
                  {book.status === "reading" && (
                    <span className="ribbon" aria-hidden="true" />
                  )}
                </button>
              );
            })}
            {!loading && !books.length && index === 0 && (
              <button className="shelf-invitation" onClick={onAdd}>
                {t("＋ Place your first book")}
              </button>
            )}
          </div>
          <div className="shelf-edge" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}
const finishes = {
  walnut: "Walnut",
  cherry: "Cherry",
  light: "Natural oak",
  white: "White ash",
  black: "Ebony",
} as const;
type Finish = keyof typeof finishes;
function FinishPicker({
  finish,
  onChange,
}: {
  finish: Finish;
  onChange: (finish: Finish) => void;
}) {
  const { t } = useI18n();
  return <div className="finish-picker">
    <span>{t("Finish")}</span>
    <Dropdown className="wood-dropdown" aria-label={t("Shelf finish")} value={finish}
      onChange={(event) => onChange(event.target.value as Finish)}
      options={Object.entries(finishes).map(([value, label]) => ({
        value, label: t(label), icon: <span className={`wood-swatch swatch-${value}`} aria-hidden="true" />,
      }))} />
  </div>;
}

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
function useLibraryRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  let author = "";
  try {
    if (hash.startsWith("#autores/"))
      author = decodeURIComponent(hash.slice(9));
  } catch {
    /* Malformed URLs return to the author index. */
  }
  return {
    section: hash.startsWith("#autores")
      ? "authors"
      : hash === "#deseos"
        ? "wishlist"
        : hash === "#lista"
          ? "list"
          : "shelf",
    author,
  };
}
function App() {
  const { t } = useI18n();
  const route = useLibraryRoute();
  const [finish, setFinish] = useState<Finish>(() => {
    try {
      const saved = localStorage.getItem("antibiblioteca.shelf-finish");
      return saved && Object.hasOwn(finishes, saved)
        ? (saved as Finish)
        : "walnut";
    } catch {
      return "walnut";
    }
  });
  function changeFinish(value: Finish) {
    setFinish(value);
    try {
      localStorage.setItem("antibiblioteca.shelf-finish", value);
    } catch {
      /* Keep the selection for this session when storage is unavailable. */
    }
  }
  const [books, setBooks] = useState<Book[]>([]),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ message: string; title?: string }>({ message: "" });
  const noticeText = t(notice.message, { title: notice.title ?? "" });
  const [filter, setFilter] = useState<Status | "all">("all");
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<Book[]>([]);
  const [language, setLanguage] = useState("es");
  const [publisher, setPublisher] = useState("");
  const [searching, setSearching] = useState(false),
    [searched, setSearched] = useState(false),
    [searchError, setSearchError] = useState("");
  const [busy, setBusy] = useState<string | null>(null),
    [addingStatus, setAddingStatus] = useState<Status>("pending");
  const [addingOwnership, setAddingOwnership] = useState<Ownership>("owned");
  function openSearch(ownership: Ownership = "owned") {
    setAddingOwnership(ownership);
    setSearchError("");
    setOpen(true);
  }
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = books.find((book) => book.id === selectedId);
  const detail = useRef<HTMLDialogElement>(null);
  const dialog = useRef<HTMLDialogElement>(null),
    searchVersion = useRef(0);
  async function load() {
    setLoading(true);
    setError("");
    try {
      setBooks(await api<Book[]>("/books"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  useEffect(() => {
    if (selected) detail.current?.showModal();
    else detail.current?.close();
  }, [selected]);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    const version = ++searchVersion.current;
    setSearching(true);
    setSearchError("");
    setResults([]);
    setSearched(false);
    try {
      const found = await api<Book[]>(
        `/search?${new URLSearchParams({ q: query.trim(), language, publisher })}`,
      );
      if (version === searchVersion.current) {
        setResults(found);
        setSearched(true);
      }
    } catch (e) {
      if (version === searchVersion.current)
        setSearchError((e as Error).message);
    } finally {
      if (version === searchVersion.current) setSearching(false);
    }
  }
  async function add(book: Book) {
    setBusy(book.source_id);
    setSearchError("");
    try {
      const existing = findExistingBook(books, book);
      const saved = await api<Book>(existing ? `/books/${existing.id}` : "/books", {
        method: existing ? "PATCH" : "POST",
        body: JSON.stringify(existing
          ? { ownership: addingOwnership, status: addingStatus }
          : { ...book, ownership: addingOwnership, status: addingOwnership === "wishlist" ? "pending" : addingStatus }),
      });
      setBooks((current) => existing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
      setNotice({ message: saved.ownership === "wishlist" ? "“{title}” is now on your wishlist." : "“{title}” is now in your library.", title: saved.title });
    } catch (e) {
      setSearchError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function saveDetail(book: Book, changes: BookChanges) {
    setBusy(book.source_id);
    setError("");
    try {
      const saved = await api<Book>(`/books/${book.id}`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      });
      setBooks((current) =>
        current.map((b) => (b.id === saved.id ? saved : b)),
      );
      return saved;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  }
  async function acquire(book: Book) {
    setBusy(book.source_id);
    setError("");
    try {
      const saved = await api<Book>(`/books/${book.id}`, {
        method: "PATCH", body: JSON.stringify({ ownership: "owned" }),
      });
      setBooks((current) => current.map((item) => item.id === saved.id ? saved : item));
      setNotice({ message: "“{title}” is now in your library.", title: saved.title });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(null);
    }
  }
  async function remove(book: Book) {
    if (!window.confirm(t(book.ownership === "wishlist" ? "Remove “{title}” from your wishlist?" : "Remove “{title}” from your library?", { title: book.title }))) return;
    setBusy(book.source_id);
    try {
      await api(`/books/${book.id}`, { method: "DELETE" });
      setSelectedId(null);
      setBooks((current) => current.filter((b) => b.id !== book.id));
      setNotice({ message: "Book removed." });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const { owned: ownedBooks, wishlist: wishedBooks } = splitLibrary(books);
  const authors = groupAuthors(ownedBooks);
  const currentAuthor = authors.find((author) => author.key === route.author);
  const visible = selectBooks(ownedBooks, "", filter, "author");
  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">{t("my antilibrary")} </a>
        <div className="topbar-actions">
        <LanguagePicker />
        <button className="primary" onClick={() => openSearch(route.section === "wishlist" ? "wishlist" : "owned")}>
          {route.section === "wishlist" ? t("＋ Add to wishlist") : t("＋ Add book")}
        </button>
        </div>
      </header>
      <main aria-busy={loading}>
        <nav className="section-nav" aria-label={t("Library sections")}>
          <a
            href="#estanteria"
            aria-current={route.section === "shelf" ? "page" : undefined}
          >{t("Shelf")} </a>
          <a
            href="#lista"
            aria-current={route.section === "list" ? "page" : undefined}
          >{t("List")} {!loading && <span>{ownedBooks.length}</span>}
          </a>
          <a href="#deseos" aria-current={route.section === "wishlist" ? "page" : undefined}>{t("Wishlist")} {!loading && <span>{wishedBooks.length}</span>}
          </a>
          <a
            href="#autores"
            aria-current={route.section === "authors" ? "page" : undefined}
          >{t("Authors")} {!loading && <span>{authors.length}</span>}
          </a>
        </nav>
        {route.section === "shelf" ? (
          <section
            className="library"
            aria-label={t("My library")}
            data-finish={finish}
          >
            <div className="library-heading">
              <h1>{t("My shelf")}</h1>
              {!loading && <span>
                {ownedBooks.length} {ownedBooks.length === 1 ? t("book") : t("books")}
              </span>}
              <FinishPicker finish={finish} onChange={changeFinish} />
            </div>
            <div className="tabs" aria-label={t("Filter by reading status")}>
              {(["all", "reading", "pending", "read"] as const).map((item) => (
                <button
                  key={item}
                  aria-pressed={filter === item}
                  className={filter === item ? "active" : ""}
                  onClick={() => setFilter(item)}
                >
                  {item === "all" ? t("All books") : t(labels[item])}
                  {!loading && <span>
                    {
                      ownedBooks.filter((b) => item === "all" || b.status === item)
                        .length
                    }
                  </span>}
                </button>
              ))}
            </div>
            {error && (
              <div className="error" role="alert">
                {t(error)}{" "}
                <button onClick={() => void load()}>{t("Reload")}</button>
              </div>
            )}
            <p className="notice" role="status">
              {noticeText}
            </p>
            <Bookshelf
              books={visible}
              onOpen={(book) => setSelectedId(book.id!)}
              onAdd={() => openSearch()}
              loading={loading}
            />
            {!loading && !visible.length && ownedBooks.length > 0 && (
              <p className="shelf-message">{t("No books with this reading status.")}</p>
            )}
          </section>
        ) : route.section === "list" ? (
          <BookList
            books={ownedBooks}
            loading={loading}
            error={t(error)}
            onRetry={() => void load()}
            onOpen={(book) => setSelectedId(book.id!)}
            onAdd={() => openSearch()}
          />
        ) : route.section === "wishlist" ? (
          <Wishlist books={wishedBooks} loading={loading} busy={busy} error={t(error)} notice={noticeText}
            onRetry={() => void load()} onAdd={() => openSearch("wishlist")}
            onOpen={(book) => setSelectedId(book.id!)} onAcquire={(book) => void acquire(book)} />
        ) : (
          <section className="authors-section" aria-label={t("Authors")}>
            {route.author && (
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
                    : route.author && !loading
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
                onSave={async (display_name, sort_name) => {
                  const updated = await api<Book[]>("/authors/preference", {
                    method: "PUT",
                    body: JSON.stringify({
                      book_id: currentAuthor.books[0].id,
                      catalog_name: currentAuthor.lookupName,
                      display_name,
                      sort_name,
                    }),
                  });
                  setBooks(updated);
                }}
              />
            )}
            {error && (
              <p className="error" role="alert">
                {t(error)}{" "}
                <button onClick={() => void load()}>{t("Reload")}</button>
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
                      onClick={() => setSelectedId(book.id!)}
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
            ) : route.author ? (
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
                <button className="primary" onClick={() => openSearch()}>{t("Add a book")} </button>
              </div>
            )}
          </section>
        )}
      </main>
      <dialog
        ref={detail}
        aria-labelledby="book-title"
        onCancel={(event) => { if (busy) event.preventDefault(); else setSelectedId(null); }}
        onClick={(e) => {
          if (e.target === detail.current && !busy) setSelectedId(null);
        }}
      >
        {selected && (
          <BookDetail
            key={selected.id}
            book={selected}
            busy={busy === selected.source_id}
            error={t(error)}
            onSave={(changes) => saveDetail(selected, changes)}
            onClose={() => setSelectedId(null)}
            onRemove={() => void remove(selected)}
          />
        )}
      </dialog>
      <dialog
        aria-labelledby="search-title"
        ref={dialog}
        onCancel={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialog.current) setOpen(false);
        }}
      >
        <div className="dialog-inner">
          <div className="dialog-heading">
            <div>
              <h2 id="search-title">{addingOwnership === "wishlist" ? t("Add to wishlist") : t("Add a book")}</h2>
            </div>
            <button
              className="close"
              aria-label={t("Close search")}
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="hint">{t("Search by title, author or ISBN. We retrieve the cover and book details for you.")} </p>
          <div className="edition-filters">
            <label>{t("Language")} <Dropdown
                aria-label={t("Edition language")}
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setResults([]);
                  setSearched(false);
                  searchVersion.current++;
                  setSearching(false);
                }}
              >
                <option value="es">{t("Spanish")}</option>
                <option value="en">{t("English")}</option>
              </Dropdown>
            </label>
            <label>{t("Publisher")} <SuggestionInput aria-label={t("Publisher")} value={publisher} maxLength={100}
                placeholder={t("Any")} showOptionsLabel={t("Show options")}
                suggestions={["Herder", "Anagrama", "Alianza", "Acantilado", "Tusquets", "Seix Barral",
                  "Debolsillo", "Penguin", "Faber", "Vintage", "Oxford University Press"]}
                onChange={(event) => {
                  setPublisher(event.target.value);
                  setResults([]); setSearched(false); searchVersion.current++; setSearching(false);
                }} />
            </label>
          </div>
          <form onSubmit={search} className="search-form">
            <input
              autoFocus
              aria-label={t("Title, author or ISBN")}
              placeholder={t("Title, author or ISBN")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              minLength={2}
              maxLength={200}
              required
            />
            <button
              className="primary"
              disabled={searching || query.trim().length < 2}
            >
              {searching ? t("Searching…") : t("Search")}
            </button>
          </form>
          <label className="add-status">{t("Save to")}{" "}
            <Dropdown aria-label={t("Save to")} value={addingOwnership}
              disabled={busy !== null} onChange={(event) => setAddingOwnership(event.target.value as Ownership)}>
              <option value="owned">{t("My library · I own it")}</option>
              <option value="wishlist">{t("Wishlist · I do not own it yet")}</option>
            </Dropdown>
          </label>
          {addingOwnership === "owned" && (<label className="add-status">{t("Add as")}{" "}
            <Dropdown aria-label={t("Add as")}
              value={addingStatus}
              onChange={(e) => setAddingStatus(e.target.value as Status)}
            >
              {Object.entries(labels).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </Dropdown>
          </label>)}
          <p className="hint">{t("Only editions with a confirmed matching language are shown. Filter by publisher or search for your copy’s ISBN.")} </p>
          {searchError && (
            <p className="error" role="alert">
              {t(searchError)}
            </p>
          )}
          {searching && <p role="status">{t("Searching Open Library…")}</p>}
          {searched && !results.length && (
            <p role="status">{t("No matches found. Try the author or ISBN.")} </p>
          )}
          <div className="results">
            {results.map((book) => {
              const existing = findExistingBook(books, book);
              const exists = !!existing && (existing.ownership !== "wishlist" || addingOwnership === "wishlist");
              return (
                <article className="result" key={book.source_id}>
                  <Cover book={book} />
                  <div>
                    <h3>{book.title}</h3>
                    <p>{displayAuthor(book)}</p>
                    <p className="edition-info">
                      {book.language === "spa" ? t("Spanish") : t("English")} ·{" "}
                      {book.publisher || t("Publisher not specified")}
                      {book.publication_date && ` · ${book.publication_date}`}
                    </p>
                    <details>
                      <summary>{t("Edition details")}</summary>
                      {book.isbn && <small>{t("ISBN:")} {book.isbn}</small>}
                      <a href={catalogLink(book).url} target="_blank" rel="noreferrer">
                        {t("View on")} {catalogLink(book).label} ↗
                      </a>
                      {book.work_id && (
                        <a href={`https://openlibrary.org/works/${book.work_id}#editions-list`} target="_blank" rel="noreferrer">
                          {t("Other editions on Open Library")} ↗
                        </a>
                      )}
                    </details>
                  </div>
                  <button
                    className="add-button"
                    disabled={exists || busy !== null}
                    onClick={() => void add(book)}
                  >
                    {exists
                      ? existing?.ownership === "wishlist" ? t("On wishlist ✓") : t("In your library ✓")
                      : busy === book.source_id
                        ? t("Saving…")
                        : existing?.ownership === "wishlist" ? t("I have it now") : addingOwnership === "wishlist" ? t("Save to wishlist") : t("Add")}
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LanguageProvider><App /></LanguageProvider>
  </React.StrictMode>,
);
