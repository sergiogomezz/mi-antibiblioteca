export const spineStyles = {
  neutral: {
    label: "Neutral",
    publisher: "",
    colour: "#d6cdb8",
    ink: "#2f302a",
    height: 238,
  },
  herder: {
    label: "Herder · white",
    publisher: "Herder",
    colour: "#eeede5",
    ink: "#17648a",
    height: 248,
  },
  "herder-green": {
    label: "Herder · green",
    publisher: "Herder",
    colour: "#a0bc32",
    ink: "#20231b",
    height: 248,
  },
  anagrama: {
    label: "Anagrama · cream",
    publisher: "ANAGRAMA",
    colour: "#e8ddac",
    ink: "#26241c",
    height: 247,
  },
  "anagrama-compactos": {
    label: "Anagrama · Compactos",
    publisher: "ANAGRAMA",
    colour: "#cbb83d",
    ink: "#22221d",
    height: 225,
  },
  alianza: {
    label: "Alianza · paperback",
    publisher: "Alianza",
    colour: "#242421",
    ink: "#f4eee0",
    height: 224,
  },
  acantilado: {
    label: "Acantilado · red",
    publisher: "ACANTILADO",
    colour: "#b82d25",
    ink: "#f6edd8",
    height: 252,
  },
  "penguin-classics": {
    label: "Penguin Classics · black",
    publisher: "PENGUIN",
    colour: "#222320",
    ink: "#f4f0e8",
    height: 245,
  },
  "penguin-orange": {
    label: "Penguin · classic orange",
    publisher: "PENGUIN",
    colour: "#e98627",
    ink: "#28251c",
    height: 228,
  },
  "alfaguara": {
    label: "Alfaguara",
    publisher: "Alfaguara",
    colour: "#edeee7",
    ink: "#222823",
    height: 244,
  },
  "debolsillo": {
    label: "Debolsillo",
    publisher: "Debolsillo",
    colour: "#f0e9d7",
    ink: "#282921",
    height: 218,
  },
  "debate": {
    label: "Debate",
    publisher: "Debate",
    colour: "#292e34",
    ink: "#fff5de",
    height: 254,
  },
  "random-house": {
    label: "Literatura Random House",
    publisher: "Random House",
    colour: "#e4e5dc",
    ink: "#242424",
    height: 251,
  },
  "planeta": {
    label: "Planeta",
    publisher: "Planeta",
    colour: "#315976",
    ink: "#fff6e0",
    height: 242,
  },
  "emece": {
    label: "Emecé",
    publisher: "Emecé",
    colour: "#e4d6ac",
    ink: "#2b2923",
    height: 230,
  },
  "ediciones-b": {
    label: "Ediciones B",
    publisher: "Ediciones B",
    colour: "#38554a",
    ink: "#fcf4de",
    height: 243,
  },
  "factoria": {
    label: "La Factoría de Ideas",
    publisher: "La Factoría",
    colour: "#342e4b",
    ink: "#faf4e4",
    height: 243,
  },
  "oreilly": {
    label: "O’Reilly",
    publisher: "O’Reilly",
    colour: "#f5f0e6",
    ink: "#242520",
    height: 254,
  },
  "manning": {
    label: "Manning",
    publisher: "Manning",
    colour: "#b6572b",
    ink: "#fff8e9",
    height: 256,
  },
  "orbit": {
    label: "Orbit",
    publisher: "Orbit",
    colour: "#202d38",
    ink: "#f4f0e4",
    height: 243,
  },
} as const;
export type SpineStyle = keyof typeof spineStyles;
export type SpineBook = {
  source_id: string;
  isbn?: string | null;
  publisher?: string | null;
  number_of_pages?: number | null;
  spine_style?: SpineStyle | null;
};

const editionStyles: Partial<Record<string, SpineStyle>> = {
  "9788425423314": "herder-green",
  "9788433947666": "anagrama-compactos",
  "9788432033568": "planeta",
  "9788498002997": "factoria",
};

const publisherStyles: [RegExp, SpineStyle][] = [
  [/\balfaguara\b/, "alfaguara"],
  [/\bdebolsillo\b/, "debolsillo"],
  [/\bdebate\b/, "debate"],
  [/literatura random house|random house (?:espanol|espana)/, "random-house"],
  [/\bplaneta\b/, "planeta"],
  [/\bemece\b/, "emece"],
  [/\bediciones b\b/, "ediciones-b"],
  [/factoria de ideas|solaris ficcion/, "factoria"],
  [/\boreilly\b/, "oreilly"],
  [/\bmanning\b/, "manning"],
  [/\borbit\b/, "orbit"],
];

export function automaticSpine(book: SpineBook): SpineStyle {
  const editionStyle = editionStyles[book.isbn ?? ""];
  if (editionStyle) return editionStyle;
  const publisher = (book.publisher ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase();
  if (/\bherder\b/.test(publisher))
    return book.source_id === "OL26482265M" ? "herder-green" : "herder";
  if (/\banagrama\b/.test(publisher))
    return /compactos/.test(publisher) ? "anagrama-compactos" : "anagrama";
  if (/\balianza\b/.test(publisher)) return "alianza";
  if (/\bacantilado\b/.test(publisher)) return "acantilado";
  // A publishing group is not a collection. Never infer Classics from PRH.
  if (/penguin classics/.test(publisher)) return "penguin-classics";
  if (/\bpenguin\b/.test(publisher) && !/random house/.test(publisher))
    return "penguin-orange";
  return publisherStyles.find(([pattern]) => pattern.test(publisher))?.[1] ?? "neutral";
}
export function binding(book: SpineBook) {
  const style =
    book.spine_style && book.spine_style in spineStyles
      ? book.spine_style
      : automaticSpine(book);
  const preset = spineStyles[style];
  const hash = [...book.source_id].reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0,
  );
  const compactColours = [
    "#e0b83c",
    "#a2bba2",
    "#b58ab0",
    "#77b3c5",
    "#c65e3c",
    "#b8c25b",
  ];
  return {
    ...preset,
    style,
    width: book.number_of_pages
      ? Math.max(12, Math.min(110, 6 + book.number_of_pages * 0.06))
      : 24,
    colour:
      style === "anagrama-compactos"
        ? compactColours[hash % compactColours.length]
        : preset.colour,
  };
}
