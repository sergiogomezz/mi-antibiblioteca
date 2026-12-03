import { useEffect, useRef, useState } from "react";
import { Dropdown } from "./Dropdown";
import { useI18n } from "./LanguageProvider";
import { displayAuthor } from "./authors";
import { labels, selectBooks, type Book, type Status } from "./books";
import { binding } from "./spines";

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
                          look.width < 21 ? 7 : 8,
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

const finishStorageKey = "antibiblioteca.shelf-finish";
// Survives leaving the shelf section when storage is unavailable.
let sessionFinish: Finish = "walnut";
function readFinish(): Finish {
  try {
    const saved = localStorage.getItem(finishStorageKey);
    return saved && Object.hasOwn(finishes, saved) ? (saved as Finish) : sessionFinish;
  } catch {
    return sessionFinish;
  }
}

export function ShelfView({
  books,
  loading,
  error,
  notice,
  filter,
  onFilterChange,
  onRetry,
  onOpen,
  onAdd,
}: {
  books: Book[];
  loading: boolean;
  error: string;
  notice: string;
  filter: Status | "all";
  onFilterChange: (filter: Status | "all") => void;
  onRetry: () => void;
  onOpen: (book: Book) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const [finish, setFinish] = useState<Finish>(readFinish);
  function changeFinish(value: Finish) {
    setFinish(value);
    sessionFinish = value;
    try {
      localStorage.setItem(finishStorageKey, value);
    } catch {
      /* Keep the selection for this session when storage is unavailable. */
    }
  }
  const visible = selectBooks(books, "", filter, "author");
  return (
    <section
      className="library"
      aria-label={t("My library")}
      data-finish={finish}
    >
      <div className="library-heading">
        <h1>{t("My shelf")}</h1>
        {!loading && <span>
          {books.length} {books.length === 1 ? t("book") : t("books")}
        </span>}
        <FinishPicker finish={finish} onChange={changeFinish} />
      </div>
      <div className="tabs" aria-label={t("Filter by reading status")}>
        {(["all", "reading", "pending", "read"] as const).map((item) => (
          <button
            key={item}
            aria-pressed={filter === item}
            className={filter === item ? "active" : ""}
            onClick={() => onFilterChange(item)}
          >
            {item === "all" ? t("All books") : t(labels[item])}
            {!loading && <span>
              {
                books.filter((b) => item === "all" || b.status === item)
                  .length
              }
            </span>}
          </button>
        ))}
      </div>
      {error && (
        <div className="error" role="alert">
          {t(error)}{" "}
          <button onClick={onRetry}>{t("Reload")}</button>
        </div>
      )}
      <p className="notice" role="status">
        {notice}
      </p>
      <Bookshelf
        books={visible}
        onOpen={onOpen}
        onAdd={onAdd}
        loading={loading}
      />
      {!loading && !visible.length && books.length > 0 && (
        <p className="shelf-message">{t("No books with this reading status.")}</p>
      )}
    </section>
  );
}
