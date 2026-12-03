import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { api } from "./api";
import { Cover } from "./BookCover";
import { Dropdown, SuggestionInput } from "./Dropdown";
import { useI18n } from "./LanguageProvider";
import { displayAuthor } from "./authors";
import { catalogLink, findExistingBook, labels, type Book, type Ownership, type Status } from "./books";

export type SearchDialogHandle = { open: (ownership: Ownership) => void };

const publisherSuggestions = [
  "Akal", "Acantilado", "Alfaguara", "Alianza", "Anagrama", "Ariel",
  "Debolsillo", "Destino", "Galaxia Gutenberg", "Gredos", "Herder",
  "Impedimenta", "Paidós", "Planeta", "Salamandra", "Seix Barral",
  "Siruela", "Taurus", "Turner", "Tusquets",
  "Addison-Wesley", "Apress", "Cambridge University Press", "Faber",
  "HarperCollins", "Manning", "MIT Press", "No Starch Press",
  "O'Reilly", "Oxford University Press", "Packt", "Penguin",
  "Pragmatic Bookshelf", "Princeton University Press", "Routledge",
  "Simon & Schuster", "Vintage", "Wiley",
];

export function SearchDialog({ ref, books, busy, onAdd }: {
  ref: Ref<SearchDialogHandle>;
  books: Book[];
  busy: string | null;
  /** Saves the result; rejects with a message key when it fails. */
  onAdd: (book: Book, ownership: Ownership, status: Status) => Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<Book[]>([]);
  const [language, setLanguage] = useState("es");
  const [publisher, setPublisher] = useState("");
  const [searching, setSearching] = useState(false),
    [searched, setSearched] = useState(false),
    [searchError, setSearchError] = useState("");
  const [addingStatus, setAddingStatus] = useState<Status>("pending");
  const [addingOwnership, setAddingOwnership] = useState<Ownership>("owned");
  const dialog = useRef<HTMLDialogElement>(null),
    searchVersion = useRef(0);
  useImperativeHandle(ref, () => ({
    open(ownership) {
      setAddingOwnership(ownership);
      setSearchError("");
      setOpen(true);
    },
  }));
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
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
  /** Edition filters changed: drop results and ignore any search still in flight. */
  function discardResults() {
    setResults([]);
    setSearched(false);
    searchVersion.current++;
    setSearching(false);
  }
  async function add(book: Book) {
    setSearchError("");
    try {
      await onAdd(book, addingOwnership, addingStatus);
    } catch (e) {
      setSearchError((e as Error).message);
    }
  }
  return (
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
                discardResults();
              }}
            >
              <option value="es">{t("Spanish")}</option>
              <option value="en">{t("English")}</option>
            </Dropdown>
          </label>
          <label>{t("Publisher")} <SuggestionInput aria-label={t("Publisher")} value={publisher} maxLength={100}
              placeholder={t("Any")} showOptionsLabel={t("Show options")}
              suggestions={publisherSuggestions}
              onChange={(event) => {
                setPublisher(event.target.value);
                discardResults();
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
  );
}
