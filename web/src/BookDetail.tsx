import { Dropdown } from "./Dropdown";
import { useI18n } from "./LanguageProvider";
import { useRef, useState } from "react";
import { amazonSearchUrl } from "./amazon";
import { Cover } from "./BookCover";
import { displayAuthor } from "./authors";
import { labels, type Book, type Status, type Ownership } from "./books";
import { automaticSpine, spineStyles, type SpineStyle } from "./spines";

export type BookChanges = {
  title: string;
  isbn: string | null;
  amazon_url: string | null;
  number_of_pages: number | null;
  status: Status;
  ownership: Ownership;
  spine_style: SpineStyle | null;
};

type EditionMetadata = {
  isbn: string | null;
  number_of_pages: number | null;
  title?: string;
  publisher?: string;
  publication_date?: string;
  source: "google_books" | "open_library" | null;
  source_url: string | null;
  notice?: string | null;
};

export function BookDetail({ book, busy, error, onSave, onClose, onRemove }: {
  book: Book;
  busy: boolean;
  error: string;
  onSave: (changes: BookChanges) => Promise<Book | null>;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(book.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [pages, setPages] = useState(String(book.number_of_pages ?? ""));
  const [ownership, setOwnership] = useState<Ownership>(book.ownership ?? "owned");
  const [status, setStatus] = useState<Status>(book.status ?? "pending");
  const [style, setStyle] = useState<SpineStyle | "auto">(book.spine_style ?? "auto");
  const [isbn, setIsbn] = useState(book.isbn ?? "");
  const [amazonUrl, setAmazonUrl] = useState(book.amazon_url ?? "");
  const [metadata, setMetadata] = useState<EditionMetadata | null>(null);
  const [metadataError, setMetadataError] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const lookupVersion = useRef(0);
  const fieldsDisabled = busy || lookingUp;
  async function lookupMetadata() {
    const version = ++lookupVersion.current;
    setLookingUp(true);
    setMetadataError("");
    setMetadata(null);
    try {
      const query = isbn.trim() ? `?${new URLSearchParams({ isbn: isbn.trim() })}` : "";
      const response = await fetch(`/api/books/${book.id}/metadata${query}`);
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : t("Could not retrieve the details."));
      if (version !== lookupVersion.current) return;
      const found = result as EditionMetadata;
      setMetadata(found);
      setIsbn(found.isbn ?? "");
      // Existing page counts (including manual corrections) always win.
      if (!pages && found.number_of_pages) setPages(String(found.number_of_pages));
      setSaved(false);
    } catch (error) {
      if (version === lookupVersion.current) setMetadataError((error as Error).message);
    } finally {
      if (version === lookupVersion.current) setLookingUp(false);
    }
  }
  const [saved, setSaved] = useState(false);
  const dirty = title.trim() !== book.title || pages !== String(book.number_of_pages ?? "") ||
    ownership !== (book.ownership ?? "owned") || status !== book.status || style !== (book.spine_style ?? "auto") ||
    isbn.trim() !== (book.isbn ?? "") || amazonUrl.trim() !== (book.amazon_url ?? "");

  return (
    <form className="dialog-inner" onChange={() => setSaved(false)} onSubmit={async (event) => {
      event.preventDefault();
      if (!title.trim()) {
        setEditingTitle(true);
        return;
      }
      const updated = await onSave({ title: title.trim(), number_of_pages: pages ? Number(pages) : null,
        status, ownership, spine_style: style === "auto" ? null : style,
        isbn: isbn.trim() || null, amazon_url: amazonUrl.trim() || null });
      if (updated) {
        setTitle(updated.title);
        setIsbn(updated.isbn ?? "");
        setAmazonUrl(updated.amazon_url ?? "");
        setPages(pages ? String(Number(pages)) : "");
        setEditingTitle(false);
        setSaved(true);
      }
    }}>
      <div className="dialog-heading">
        <h2 id="book-title" className="editable-title">
          {editingTitle ? (
            <textarea className="title-editor" aria-label={t("Title")} autoFocus required
              maxLength={1000} rows={2} value={title} disabled={fieldsDisabled}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); if (title.trim()) setEditingTitle(false); }
                if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setEditingTitle(false); }
              }} />
          ) : (
            <button type="button" className="title-trigger" aria-label={t("Edit title: {title}", { title })}
              title={t("Edit title")} disabled={fieldsDisabled} onClick={() => setEditingTitle(true)}>
              {title || t("Enter a title")}<span className="title-pencil" aria-hidden="true"> ✎</span>
            </button>
          )}
        </h2>
        <button type="button" className="close" aria-label={t("Close book details")}
          disabled={fieldsDisabled} onClick={onClose}>×</button>
      </div>
      <div className="book-detail">
        <Cover book={book} />
        <div className="book-detail-fields">
          <p>{displayAuthor(book)}</p>
          {book.publisher && <p className="hint">{book.publisher} · {book.language === "spa" ? t("Spanish") : book.language === "eng" ? t("English") : t("Language not specified")}</p>}
          {book.publication_date ? <p className="hint">{t("Edition publication:")} {book.publication_date}</p> : book.year && <p className="hint">{t("First published:")} {book.year}</p>}
          <section className="edition-links" aria-label={t("Edition links and details")}>
            <a className="amazon-link" href={book.amazon_url || amazonSearchUrl({ ...book, author: displayAuthor(book) })}
              target="_blank" rel="noopener noreferrer">
              {book.amazon_url ? t("View on Amazon ↗") : t("Search Amazon ↗")}
            </a>
            <details className="edition-link-editor">
              <summary>{t("Edit ISBN and link")}</summary>
            <label>{t("Amazon link")} <input type="url" value={amazonUrl} disabled={fieldsDisabled} maxLength={2000}
                placeholder="https://www.amazon.es/dp/…"
                onChange={(event) => setAmazonUrl(event.target.value)} />
            </label>
            <p className="hint">{t("Save the link to the edition matching your book.")}</p>
            <label>ISBN
              <input value={isbn} disabled={fieldsDisabled} maxLength={32}
                placeholder={t("ISBN-10 or ISBN-13")}
                onChange={(event) => { setIsbn(event.target.value); setMetadata(null); setMetadataError(""); }} />
            </label>
            </details>
            <button type="button" className="add-button metadata-lookup" disabled={fieldsDisabled}
              onClick={() => void lookupMetadata()}>{lookingUp ? t("Looking up details…") : t("Look up edition details")}</button>
            {metadataError && <p className="error" role="alert">{t(metadataError)}</p>}
            {metadata && <div className="metadata-result" role="status">
              {metadata.notice && <p>{t(metadata.notice)}</p>}
              {metadata.source_url && <a href={metadata.source_url} target="_blank" rel="noopener noreferrer">
                {metadata.source === "google_books" ? "Google Books" : "Open Library"} ↗</a>}
              {metadata.title && <p>{metadata.title}</p>}
              {(metadata.publisher || metadata.publication_date) && <p>{[metadata.publisher, metadata.publication_date].filter(Boolean).join(" · ")}</p>}
              <p>{metadata.number_of_pages ? t("{count} pages in the source. Your existing page count is preserved.", { count: metadata.number_of_pages }) : t("No reliable page count was found for this ISBN and language.")}</p>
            </div>}
          </section>
          <div className="pages-form">
            <label>{t("Pages")} <input name="pages" type="number" min="1" max="20000"
              value={pages} disabled={fieldsDisabled} onChange={(event) => setPages(event.target.value)}
              placeholder={t("Unknown")} aria-label={t("Page count")} /></label>
          </div>
          {!pages && <p className="hint">{t("Page count unknown: provisional spine width.")}</p>}
          <label>{t("Collection")} <Dropdown aria-label={t("Collection")} value={ownership} disabled={fieldsDisabled}
            onChange={(event) => setOwnership(event.target.value as Ownership)}>
            <option value="owned">{t("My library · I own it")}</option>
            <option value="wishlist">{t("Wishlist · I do not own it yet")}</option>
          </Dropdown></label>
          <label>{t("Reading status")} <Dropdown aria-label={t("Reading status")} value={status} disabled={fieldsDisabled}
            onChange={(event) => setStatus(event.target.value as Status)}>
            {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </Dropdown></label>
          <label className="spine-picker">{t("Spine style")} <Dropdown aria-label={t("Spine style")} value={style} disabled={fieldsDisabled}
              onChange={(event) => setStyle(event.target.value as SpineStyle | "auto")}>
              <option value="auto">{t("Automatic ·")} {t(spineStyles[automaticSpine(book)].label)}</option>
              {Object.entries(spineStyles).map(([key, preset]) => <option key={key} value={key}>{t(preset.label)}</option>)}
            </Dropdown>
          </label>
          <p className="hint">{t("Approximate design. Choose a collection if the automatic style does not match your copy.")}</p>
        </div>
      </div>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <div className="detail-actions">
        <button type="button" className="remove" disabled={fieldsDisabled} onClick={onRemove}>{book.ownership === "wishlist" ? t("Remove from wishlist") : t("Remove from my library")}</button>
        <div className="detail-save">
          <span className="hint" role="status">{saved && !dirty ? t("Changes saved") : dirty ? t("Unsaved changes") : ""}</span>
          <button type="submit" className="primary" disabled={fieldsDisabled || !dirty}>{busy ? t("Saving…") : t("Save changes")}</button>
        </div>
      </div>
    </form>
  );
}
