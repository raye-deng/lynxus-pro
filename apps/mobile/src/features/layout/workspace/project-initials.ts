export function projectInitials(title: string): string {
  const words = title
    .trim()
    .split(/[\s\-_./]+/u)
    .filter(Boolean);
  const letters =
    words.length > 1
      ? words
          .slice(0, 2)
          .map((word) => Array.from(word)[0])
          .join("")
      : Array.from(words[0] ?? "")
          .slice(0, 2)
          .join("");
  return letters.toLocaleUpperCase() || "··";
}
