import { useEffect, useState } from "react";

export type LibrarySection = "shelf" | "list" | "wishlist" | "authors";
export type LibraryRoute = { section: LibrarySection; author: string };

export function parseLibraryRoute(hash: string): LibraryRoute {
  let author = "";
  try {
    if (hash.startsWith("#autores/")) author = decodeURIComponent(hash.slice(9));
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

export function useLibraryRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return parseLibraryRoute(hash);
}
