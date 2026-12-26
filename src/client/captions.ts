/** Splits a long line into caption-sized pieces at word breaks, balanced so none is a lone word. */
export function captionPieces(text: string, max = 76): string[] {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean) return [];
  const count = Math.ceil(clean.length / max);
  if (count === 1) return [clean];
  const goal = clean.length / count;
  const pieces: string[] = [];
  let piece = "";
  for (const word of clean.split(" ")) {
    const longer = piece ? `${piece} ${word}` : word;
    const full = longer.length > max || (piece.length >= goal && pieces.length < count - 1);
    if (piece && full) {
      pieces.push(piece);
      piece = word;
    } else {
      piece = longer;
    }
  }
  if (piece) pieces.push(piece);
  return pieces;
}

/** The piece on screen when `progress` (0 to 1) of the line has been said. Longer pieces stay longer. */
export function captionAt(text: string, progress: number, max?: number): string {
  const pieces = captionPieces(text, max);
  const total = pieces.reduce((n, p) => n + p.length, 0);
  let said = 0;
  for (const p of pieces) {
    said += p.length;
    if (progress < said / total) return p;
  }
  return pieces.at(-1) ?? "";
}
