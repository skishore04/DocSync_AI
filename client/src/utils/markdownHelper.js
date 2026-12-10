import { marked } from 'marked';
import DOMPurify from 'dompurify';

export function slugifyHeading(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export function addDocumentHeadingIds(root) {
  const used = new Set(Array.from(root.querySelectorAll('[id]'), (node) => node.id));
  for (const heading of root.querySelectorAll('h2, h3, h4, h5, h6')) {
    if (heading.id) continue;
    const base = slugifyHeading(heading.textContent) || 'section';
    let id = base;
    for (let suffix = 1; used.has(id); suffix += 1) id = `${base}-${suffix}`;
    heading.id = id;
    used.add(id);
  }
}

/**
 * Converts Markdown to DOMPurify-sanitized HTML for live HTML, PDF, and Word previews.
 */
export function renderSanitizedDocHtml(markdown = '', { headingAnchors = false } = {}) {
  if (!markdown || !String(markdown).trim()) return '';
  const rawHtml = marked.parse(String(markdown), {
    gfm: true,
    breaks: false,
  });
  const html = DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
  if (!headingAnchors) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  addDocumentHeadingIds(template.content);
  return template.innerHTML;
}

/**
 * Extracts H1–H3 outline headings from Markdown tokens for sidebar navigation in HTML View.
 */
export function extractMarkdownHeadings(markdown = '') {
  if (!markdown || !String(markdown).trim()) return [];
  const tokens = marked.lexer(String(markdown), { gfm: true });
  const headings = [];
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth <= 3) {
      headings.push({
        depth: token.depth,
        text: String(token.text || '').replace(/[`*_]/g, ''),
        id: slugifyHeading(token.text),
      });
    }
  }
  return headings;
}
