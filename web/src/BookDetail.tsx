import { Dropdown } from "./Dropdown";
import { useI18n } from "./LanguageProvider";
import { useEffect, useEffectEvent, useImperativeHandle, useState, type Ref } from "react";
import { amazonSearchUrl } from "./amazon";
import { api, genericErrorMessage } from "./api";
import { Cover } from "./BookCover";
import { displayAuthor } from "./authors";
import { labels, type Book, type Status, type Ownership } from "./books";
import { automaticSpine, spineStyles, type SpineStyle } from "./spines";

export type BookChanges = Partial<{
  title: string;
  isbn: string | null;
  amazon_url: string | null;
  number_of_pages: number | null;
  status: Status;
  ownership: Ownership;
  spine_style: SpineStyle | null;
}>;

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

export function BookDetail({ book, busy, error, onSave, onClose, onRemove, ref }: {
  ref: Ref<{ close: () => void }>;
  book: Book;
  busy: boolean;
  error: string;
  onSave: (changes: BookChanges) => Promise<Book>;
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
  const [invalidPages, setInvalidPages] = useState(false);
  const fieldsDisabled = busy || lookingUp;
  async function lookupMetadata() {
    setLookingUp(true);
    setMetadataError("");
    setMetadata(null);
    try {
      const query = isbn.trim() ? `?${new URLSearchParams({ isbn: isbn.trim() })}` : "";
      const found = await api<EditionMetadata>(`/books/${book.id}/metadata${query}`);
      setMetadata(found);
      if (!isbn.trim() && found.isbn) setIsbn(found.isbn);
      // Existing page counts (including manual corrections) always win.
      if (!pages && found.number_of_pages) setPages(String(found.number_of_pages));
    } catch (error) {
      const message = (error as Error).message;
      setMetadataError(message === genericErrorMessage ? "Could not retrieve the details." : message);
    } finally {
      setLookingUp(false);
    }
  }
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [failedDraft, setFailedDraft] = useState<string | null>(null);
  const pageCount = pages ? Number(pages) : null;
  const changes: BookChanges = {
    ...(title.trim() !== book.title && { title: title.trim() }),
    ...(pageCount !== (book.number_of_pages ?? null) && { number_of_pages: pageCount }),
    ...(ownership !== (book.ownership ?? "owned") && { ownership }),
    ...(status !== (book.status ?? "pending") && { status }),
    ...(style !== (book.spine_style ?? "auto") && { spine_style: style === "auto" ? null : style }),
    ...(isbn.trim() !== (book.isbn ?? "") && { isbn: isbn.trim() || null }),
    ...(amazonUrl.trim() !== (book.amazon_url ?? "") && { amazon_url: amazonUrl.trim() || null }),
  };
  const dirty = Object.keys(changes).length > 0;
  const draftKey = JSON.stringify(changes);
  const validationError = !title.trim() ? "Enter a title" : invalidPages ? "Enter a whole page count from 1 to 20,000." : "";

  function requestClose() {
    setFailedDraft(null);
    setClosing(true);
  }
  useImperativeHandle(ref, () => ({ close: requestClose }));

  const persist = useEffectEvent(async () => {
    setSaveError("");
    if (validationError) {
      setSaveError(validationError);
      setClosing(false);
      return;
    }
    if (!dirty) {
      if (closing) onClose();
      return;
    }
    setSaving(true);
    try {
      const updated = await onSave(changes);
      // Keep newer typing while accepting the server's normalized values.
      if ("title" in changes) setTitle((current) => current === title ? updated.title : current);
      if ("isbn" in changes) setIsbn((current) => current === isbn ? updated.isbn ?? "" : current);
      if ("amazon_url" in changes) setAmazonUrl((current) => current === amazonUrl ? updated.amazon_url ?? "" : current);
      if ("number_of_pages" in changes) {
        setPages((current) => current === pages ? String(updated.number_of_pages ?? "") : current);
      }
    } catch (error) {
      setSaveError((error as Error).message);
      setFailedDraft(draftKey);
      setClosing(false);
    } finally {
      setSaving(false);
    }
  });
  useEffect(() => {
    if (saving || fieldsDisabled || (!closing && draftKey === failedDraft)) return;
    const timer = window.setTimeout(() => void persist(), closing ? 0 : 500);
    return () => window.clearTimeout(timer);
  }, [draftKey, failedDraft, validationError, saving, fieldsDisabled, closing]);

  return (
    <form className="dialog-inner" onSubmit={(event) => event.preventDefault()}>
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
          disabled={busy} onClick={requestClose}>×</button>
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
            <button type="button" className="add-button metadata-lookup" disabled={fieldsDisabled || saving}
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
              value={pages} disabled={fieldsDisabled} onChange={(event) => {
                setPages(event.target.value);
                setInvalidPages(!event.target.validity.valid);
              }}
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
      {(saveError || error) && <p className="error" role="alert">{t(saveError || error)}</p>}
      <div className="detail-actions">
        <button type="button" className="remove" disabled={fieldsDisabled || saving} onClick={onRemove}>{book.ownership === "wishlist" ? t("Remove from wishlist") : t("Remove from my library")}</button>
        <span className="hint" role="status">{saving ? t("Saving…") : ""}</span>
      </div>
    </form>
  );
}
