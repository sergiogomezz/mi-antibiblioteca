import { useEffect, useState } from "react";
import { api } from "./api";
import { authorInitials, type Portrait } from "./authors";
import { useI18n } from "./LanguageProvider";

export function AuthorPortrait({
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
