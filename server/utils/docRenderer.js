import { normalizeRepoPath } from './noiseFilter.js';

export function deriveHtmlDocPath(targetDocPath = 'documentations/PROJECT_DOCS.md') {
  const normalized = normalizeRepoPath(targetDocPath) || 'documentations/PROJECT_DOCS.md';
  if (/\.mdx?$/i.test(normalized)) {
    return normalized.replace(/\.mdx?$/i, '.html');
  }
  return `${normalized}.html`;
}

export function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sanitizeHref(url = '') {
  const trimmed = String(url).trim();
  if (/^(https?:\/\/|\/|#)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

function formatInlineMarkdown(text = '') {
  // Escape HTML first so raw tags/scripts can never inject into output
  let html = escapeHtml(text);

  // Protect inline code spans before applying bold/italic/link rules
  const codeTokens = [];
  html = html.replace(/`([^`]+)`/g, (_match, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${code}</code>`);
    return `\u0000CODE_${idx}\u0000`;
  });

  // Markdown links [label](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, href) => {
    const attributes = href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"';
    return `<a href="${sanitizeHref(href)}"${attributes}>${label}</a>`;
  });

  // Bold & italic
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // Restore inline code
  html = html.replace(/\u0000CODE_(\d+)\u0000/g, (_m, idx) => codeTokens[Number(idx)] || '');
  return html;
}

function isTableRow(line) {
  return /^\s*\|.+\|\s*$/.test(line);
}

function isTableSeparator(line) {
  return /^\s*\|(?:\s*:?-{3,}:?\s*\|)+\s*$/.test(line);
}

function splitTableCells(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|'));
}

/**
 * Renders Markdown to sanitized HTML safely by escaping all raw HTML tokens before formatting.
 */
export function renderMarkdownToSanitizedHtml(markdown = '') {
  const lines = String(markdown || '').replaceAll('\r\n', '\n').split('\n');
  const out = [];
  const headingIds = new Set();
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code blocks
    const openingFence = line.match(/^ {0,3}(`{3,}|~{3,})\s*(.*)$/);
    if (openingFence) {
      const [, fence, info] = openingFence;
      const closeFence = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`);
      const lang = escapeHtml(info.trim());
      const codeLines = [];
      i += 1;
      while (i < lines.length && !closeFence.test(lines[i])) {
        codeLines.push(escapeHtml(lines[i]));
        i += 1;
      }
      const langAttr = lang ? ` class="language-${lang}"` : '';
      const langHeader = lang ? `<div class="code-lang">${lang}</div>` : '';
      out.push(`<div class="code-block">${langHeader}<pre><code${langAttr}>${codeLines.join('\n')}</code></pre></div>`);
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const title = headingMatch[2].trim();
      let attribute = '';
      if (level > 1) {
        const baseId = title.toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-') || 'section';
        let id = baseId;
        for (let suffix = 1; headingIds.has(id); suffix += 1) id = `${baseId}-${suffix}`;
        headingIds.add(id);
        attribute = ` id="${id}"`;
      }
      out.push(`<h${level}${attribute}>${formatInlineMarkdown(title)}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*---+\s*$/.test(line)) {
      out.push('<hr />');
      i += 1;
      continue;
    }

    // Markdown table
    if (isTableRow(line) && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInlineMarkdown(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${formatInlineMarkdown(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote>${formatInlineMarkdown(quoteLines.join(' '))}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*[-*]\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdown(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
        i += 1;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^ {0,3}(?:`{3,}|~{3,})/.test(lines[i]) &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^\s*---+\s*$/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    out.push(`<p>${formatInlineMarkdown(paraLines.join(' '))}</p>`);
  }

  return out.join('\n');
}

/**
 * Generates a complete, standalone, sanitized HTML5 documentation file with embedded styling.
 */
export function renderStandaloneDocsHtml({
  markdown = '',
  repoName = 'Repository',
  branchName = 'main',
  commitSha = '',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
}) {
  const safeRepo = escapeHtml(repoName);
  const safeBranch = escapeHtml(branchName);
  const safeSha = escapeHtml(String(commitSha || '').slice(0, 7));
  const safePath = escapeHtml(targetDocPath);
  const bodyHtml = renderMarkdownToSanitizedHtml(markdown);
  const generatedAt = new Date().toISOString();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeRepo} — Project Documentation</title>
    <style>
      :root {
        --bg: #f8fafc;
        --surface: #ffffff;
        --border: #e2e8f0;
        --text: #0f172a;
        --muted: #475569;
        --accent: #4f46e5;
        --code-bg: #0f172a;
        --code-text: #e2e8f0;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px 16px;
        background: var(--bg);
        color: var(--text);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
        line-height: 1.65;
      }
      .container {
        max-width: 920px;
        margin: 0 auto;
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: 16px;
        padding: 40px 44px;
        box-shadow: 0 4px 20px rgba(15, 23, 42, 0.04);
      }
      .meta-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 18px;
        align-items: center;
        padding-bottom: 18px;
        margin-bottom: 26px;
        border-bottom: 1px solid var(--border);
        font-size: 12px;
        color: var(--muted);
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
      .meta-pill {
        background: #eef2ff;
        color: var(--accent);
        border: 1px solid #c7d2fe;
        padding: 3px 9px;
        border-radius: 9999px;
        font-weight: 600;
      }
      h1, h2, h3, h4 { color: #09090b; line-height: 1.3; margin-top: 1.6em; margin-bottom: 0.6em; }
      h1 { font-size: 2rem; margin-top: 0; padding-bottom: 10px; border-bottom: 1px solid var(--border); }
      h2 { font-size: 1.35rem; scroll-margin-top: 1rem; }
      h2:target, h3:target, h4:target { text-decoration: underline; text-underline-offset: 4px; }
      h3 { font-size: 1.1rem; }
      p { margin: 0.85em 0; color: #1e293b; }
      a { color: var(--accent); text-decoration: none; }
      a:hover { text-decoration: underline; }
      ul, ol { padding-left: 1.5rem; margin: 0.8em 0; }
      li { margin: 0.35em 0; color: #1e293b; }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.875em;
        background: #f1f5f9;
        color: #3730a3;
        padding: 2px 6px;
        border-radius: 6px;
      }
      .code-block {
        margin: 1.2em 0;
        border-radius: 12px;
        overflow: hidden;
        background: var(--code-bg);
        border: 1px solid #1e293b;
      }
      .code-lang {
        padding: 6px 14px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #94a3b8;
        background: #1e293b;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      .code-block pre {
        margin: 0;
        padding: 14px 16px;
        overflow-x: auto;
        color: var(--code-text);
        font-size: 13px;
        line-height: 1.55;
      }
      .code-block code {
        background: transparent;
        color: inherit;
        padding: 0;
      }
      blockquote {
        margin: 1em 0;
        padding: 10px 16px;
        border-left: 3px solid var(--accent);
        background: #f8fafc;
        color: var(--muted);
        border-radius: 0 8px 8px 0;
      }
      .table-wrap { overflow-x: auto; margin: 1.2em 0; }
      table { width: 100%; border-collapse: collapse; font-size: 14px; }
      th, td { border: 1px solid var(--border); padding: 9px 12px; text-align: left; }
      th { background: #f8fafc; font-weight: 600; }
      hr { border: 0; border-top: 1px solid var(--border); margin: 2em 0; }
      @media print {
        body { background: #ffffff; padding: 0; }
        .container { border: none; box-shadow: none; padding: 0; }
      }
    </style>
  </head>
  <body>
    <main class="container">
      <div class="meta-bar">
        <span class="meta-pill">DocSync AI</span>
        <span>Repo: ${safeRepo}</span>
        <span>Branch: ${safeBranch}</span>
        ${safeSha ? `<span>Commit: ${safeSha}</span>` : ''}
        <span>Source: ${safePath}</span>
        <span>Generated: ${generatedAt}</span>
      </div>
      ${bodyHtml}
    </main>
  </body>
</html>
`;
}
