import { LanguageProvider, LanguagePicker, useI18n } from "./LanguageProvider";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { splitLibrary, findExistingBook, type Book, type Status, type Ownership } from "./books";
import { api } from "./api";
import { Wishlist } from "./Wishlist";
import { BookList } from "./BookList";
import { groupAuthors } from "./authors";
import { BookDetail, type BookChanges } from "./BookDetail";
import { ShelfView } from "./Bookshelf";
import { AuthorsView, type AuthorGroup } from "./AuthorsView";
import { SearchDialog, type SearchDialogHandle } from "./SearchDialog";
import { useLibraryRoute } from "./useLibraryRoute";

function App() {
  const { t } = useI18n();
  const route = useLibraryRoute();
  const [books, setBooks] = useState<Book[]>([]),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ message: string; title?: string }>({ message: "" });
  const noticeText = t(notice.message, { title: notice.title ?? "" });
  const [filter, setFilter] = useState<Status | "all">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const searchDialog = useRef<SearchDialogHandle>(null);
  function openSearch(ownership: Ownership = "owned") {
    searchDialog.current?.open(ownership);
  }
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = books.find((book) => book.id === selectedId);
  const detail = useRef<HTMLDialogElement>(null);
  const bookDetail = useRef<{ close: () => void }>(null);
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
    if (selected) detail.current?.showModal();
    else detail.current?.close();
  }, [selected]);
  async function add(book: Book, ownership: Ownership, status: Status) {
    setBusy(book.source_id);
    try {
      const existing = findExistingBook(books, book);
      const saved = await api<Book>(existing ? `/books/${existing.id}` : "/books", {
        method: existing ? "PATCH" : "POST",
        body: JSON.stringify(existing
          ? { ownership, status }
          : { ...book, ownership, status: ownership === "wishlist" ? "pending" : status }),
      });
      setBooks((current) => existing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
      setNotice({ message: saved.ownership === "wishlist" ? "“{title}” is now on your wishlist." : "“{title}” is now in your library.", title: saved.title });
    } finally {
      setBusy(null);
    }
  }
  async function saveDetail(book: Book, changes: BookChanges) {
    setError("");
    const saved = await api<Book>(`/books/${book.id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    });
    setBooks((current) => current.map((item) => item.id === saved.id ? saved : item));
    return saved;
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
    setError("");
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
  async function saveAuthorName(author: AuthorGroup, display_name: string, sort_name: string) {
    const updated = await api<Book[]>("/authors/preference", {
      method: "PUT",
      body: JSON.stringify({
        book_id: author.books[0].id,
        catalog_name: author.lookupName,
        display_name,
        sort_name,
      }),
    });
    setBooks(updated);
  }
  const openBook = (book: Book) => setSelectedId(book.id!);
  const { owned: ownedBooks, wishlist: wishedBooks } = splitLibrary(books);
  const authors = groupAuthors(ownedBooks);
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
          <ShelfView
            books={ownedBooks}
            loading={loading}
            error={error}
            notice={noticeText}
            filter={filter}
            onFilterChange={setFilter}
            onRetry={() => void load()}
            onOpen={openBook}
            onAdd={() => openSearch()}
          />
        ) : route.section === "list" ? (
          <BookList
            books={ownedBooks}
            loading={loading}
            error={t(error)}
            onRetry={() => void load()}
            onOpen={openBook}
            onAdd={() => openSearch()}
          />
        ) : route.section === "wishlist" ? (
          <Wishlist books={wishedBooks} loading={loading} busy={busy} error={t(error)} notice={noticeText}
            onRetry={() => void load()} onAdd={() => openSearch("wishlist")}
            onOpen={openBook} onAcquire={(book) => void acquire(book)} />
        ) : (
          <AuthorsView
            authors={authors}
            routeAuthor={route.author}
            loading={loading}
            error={error}
            onRetry={() => void load()}
            onOpen={openBook}
            onAdd={() => openSearch()}
            onSaveName={saveAuthorName}
          />
        )}
      </main>
      <dialog
        ref={detail}
        aria-labelledby="book-title"
        onCancel={(event) => { event.preventDefault(); bookDetail.current?.close(); }}
        onClose={() => {
          // Browsers may close a modal without a cancelable cancel event (e.g. a
          // repeated Escape with no user activation). The book is still selected
          // because its changes were not saved: keep the dialog in sync with state.
          if (selected && !detail.current?.open) detail.current?.showModal();
        }}
        onClick={(e) => {
          if (e.target === detail.current) bookDetail.current?.close();
        }}
      >
        {selected && (
          <BookDetail
            ref={bookDetail}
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
      <SearchDialog ref={searchDialog} books={books} busy={busy} onAdd={add} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <LanguageProvider><App /></LanguageProvider>
  </React.StrictMode>,
);
