const bold = (line: string) => line.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

/** Shows paragraphs, "- " lists and **bold**. Text is never treated as HTML. */
export function RichText({ text }: { text: string }) {
  return text.split(/\n{2,}/).filter((b) => b.trim()).map((block, i) => (
    <div key={i} className="mt-2 first:mt-0">
      {block.split("\n").map((line, j) => (/^\s*[-•]\s/.test(line)
        ? <p key={j} className="ml-4 -indent-3">• {bold(line.replace(/^\s*[-•]\s+/, ""))}</p>
        : <p key={j}>{bold(line)}</p>))}
    </div>
  ));
}
