// A small, safe Markdown renderer for coach chat answers. Models write **bold**, *italic*, `code`, "- " lists,
// "1. " lists and the odd "## heading" even when asked not to; shown as plain text those marks look broken.
// Everything is HTML-escaped first, so only the tags made here reach the page. No links, images or tables.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Inline marks on one escaped line: `code` first (its inside stays as written), then **bold**/__bold__, then *italic*.
function inline(line: string): string {
  const parts = line.split(/(`[^`\n]+`)/);
  return parts
    .map((p, i) => {
      if (i % 2) return `<code>${p.slice(1, -1)}</code>`;
      return p
        .replace(/\*\*(?=\S)([^*]+?)\*\*/g, "<b>$1</b>")
        .replace(/(^|[^\w])__(?=\S)([^_]+?)__(?![\w])/g, "$1<b>$2</b>")
        .replace(/(^|[^*\w])\*(?=[^\s*])([^*]+?)\*(?![*\w])/g, "$1<i>$2</i>");
    })
    .join("");
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

// Blocks: paragraphs (blank-line separated, single line breaks kept as <br>), bullet lists, numbered lists,
// and headings shown as a bold line. Returns HTML for a bubble with class "md".
export function mdHtml(text: string): string {
  const lines = esc(String(text || "").replace(/\r\n?/g, "\n").trim()).split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[]; start: number } | null = null;
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}${list.tag === "ol" && list.start !== 1 ? ` start="${list.start}"` : ""}>${list.items.map((x) => `<li>${inline(x)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (const line of lines) {
    const b = line.match(BULLET);
    const n = !b && line.match(NUMBER);
    const h = !b && !n && line.match(HEADING);
    if (b || n) {
      flushPara();
      const tag = b ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [], start: n ? Number(n[1]) : 1 };
      list.items.push(b ? b[1] : (n as RegExpMatchArray)[2]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else if (h) {
      flushPara();
      flushList();
      out.push(`<p><b>${inline(h[1].replace(/\*\*/g, ""))}</b></p>`);
    } else if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += " " + line.trim(); // an indented line continues the list item
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return out.join("");
}
