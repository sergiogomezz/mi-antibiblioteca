export function amazonSearchUrl(book: { title: string; author: string; isbn?: string | null; language?: string | null }) {
  const language = book.language === "eng" ? "English" : book.language === "spa" ? "español" : "";
  const query = [book.title, book.author, language].filter(Boolean).join(" ");
  return `https://www.amazon.es/s?${new URLSearchParams({ i: "stripbooks", k: query })}`;
}
