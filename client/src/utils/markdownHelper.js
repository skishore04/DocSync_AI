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

/**
 * Converts Markdown to DOMPurify-sanitized HTML for live HTML, PDF, and Word previews.
 */
export function renderSanitizedDocHtml(markdown = '') {
  if (!markdown || !String(markdown).trim()) return '';
  const rawHtml = marked.parse(String(markdown), {
    gfm: true,
    breaks: false,
  });
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
  });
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
