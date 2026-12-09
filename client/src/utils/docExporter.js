import { marked } from 'marked';
import DOMPurify from 'dompurify';
import html2pdf from 'html2pdf.js';
import { saveAs } from 'file-saver';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildExportFilename({ repoName = 'repository', commitSha = '', extension = 'html' }) {
  const safeRepo = String(repoName)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'repository';
  const shortSha = String(commitSha || 'latest').slice(0, 7);
  return `${safeRepo}-docs-${shortSha}.${extension}`;
}

function renderSanitizedBodyHtml(markdown = '') {
  const parsed = marked.parse(String(markdown || ''), {
    gfm: true,
    breaks: false,
  });
  return DOMPurify.sanitize(parsed, {
    USE_PROFILES: { html: true },
  });
}

function buildMetadataHeaderHtml({ repoName, branchName, commitSha, targetDocPath }) {
  const shortSha = String(commitSha || '').slice(0, 7);
  const generatedAt = new Date().toLocaleString();
  return `
    <div style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding-bottom:14px;margin-bottom:20px;border-bottom:1px solid #e2e8f0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;color:#475569;">
      <span style="background:#eef2ff;color:#4f46e5;border:1px solid #c7d2fe;padding:2px 8px;border-radius:9999px;font-weight:600;">DocSync AI</span>
      <span>Repo: ${escapeHtml(repoName || 'Repository')}</span>
      ${branchName ? `<span>Branch: ${escapeHtml(branchName)}</span>` : ''}
      ${shortSha ? `<span>Commit: ${escapeHtml(shortSha)}</span>` : ''}
      ${targetDocPath ? `<span>Path: ${escapeHtml(targetDocPath)}</span>` : ''}
      <span>Exported: ${escapeHtml(generatedAt)}</span>
    </div>
  `;
}

/**
 * Exports sanitized standalone HTML documentation.
 */
export async function exportAsHtml({
  markdown = '',
  repoName = 'repository',
  commitSha = '',
  branchName = 'main',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
}) {
  const sanitizedBody = renderSanitizedBodyHtml(markdown);
  const metaHeader = buildMetadataHeaderHtml({ repoName, branchName, commitSha, targetDocPath });

  const standaloneHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(repoName)} — Project Documentation</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 32px 16px;
        background: #f8fafc;
        color: #0f172a;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
        line-height: 1.65;
      }
      .doc-container {
        max-width: 900px;
        margin: 0 auto;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 16px;
        padding: 40px 44px;
        box-shadow: 0 4px 20px rgba(15, 23, 42, 0.04);
      }
      h1, h2, h3, h4 { color: #09090b; line-height: 1.3; margin-top: 1.5em; margin-bottom: 0.55em; }
      h1 { font-size: 1.9rem; margin-top: 0; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
      h2 { font-size: 1.35rem; }
      h3 { font-size: 1.1rem; }
      p, li { color: #1e293b; }
      a { color: #4f46e5; text-decoration: none; }
      a:hover { text-decoration: underline; }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 0.875em;
        background: #f1f5f9;
        color: #3730a3;
        padding: 2px 6px;
        border-radius: 5px;
      }
      pre {
        background: #0f172a;
        color: #e2e8f0;
        padding: 14px 16px;
        border-radius: 12px;
        overflow-x: auto;
        font-size: 12.5px;
        line-height: 1.55;
      }
      pre code { background: transparent; color: inherit; padding: 0; }
      blockquote {
        margin: 1em 0;
        padding: 10px 16px;
        border-left: 3px solid #4f46e5;
        background: #f8fafc;
        color: #475569;
      }
      table { width: 100%; border-collapse: collapse; margin: 1.2em 0; font-size: 14px; }
      th, td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
      th { background: #f8fafc; font-weight: 600; }
      hr { border: 0; border-top: 1px solid #e2e8f0; margin: 1.8em 0; }
      @media print {
        body { background: #ffffff; padding: 0; }
        .doc-container { border: none; box-shadow: none; padding: 0; }
      }
    </style>
  </head>
  <body>
    <main class="doc-container">
      ${metaHeader}
      ${sanitizedBody}
    </main>
  </body>
</html>`;

  const filename = buildExportFilename({ repoName, commitSha, extension: 'html' });
  const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
  saveAs(blob, filename);
  return filename;
}

/**
 * Exports sanitized print-styled PDF documentation completely client-side via html2pdf.js.
 */
export async function exportAsPdf({
  markdown = '',
  repoName = 'repository',
  commitSha = '',
  branchName = 'main',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
}) {
  const sanitizedBody = renderSanitizedBodyHtml(markdown);
  const metaHeader = buildMetadataHeaderHtml({ repoName, branchName, commitSha, targetDocPath });
  const filename = buildExportFilename({ repoName, commitSha, extension: 'pdf' });

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.width = '760px';
  container.style.background = '#ffffff';
  container.style.color = '#0f172a';
  container.style.padding = '24px 28px';
  container.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif';
  container.style.fontSize = '13px';
  container.style.lineHeight = '1.6';

  const styleEl = document.createElement('style');
  styleEl.textContent = `
    .pdf-root h1 { font-size: 22px; margin: 0 0 10px; padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; color: #09090b; }
    .pdf-root h2 { font-size: 16px; margin: 18px 0 8px; color: #09090b; page-break-after: avoid; }
    .pdf-root h3 { font-size: 14px; margin: 14px 0 6px; color: #1e293b; page-break-after: avoid; }
    .pdf-root p, .pdf-root li { color: #1e293b; margin: 6px 0; }
    .pdf-root ul, .pdf-root ol { padding-left: 20px; margin: 6px 0; }
    .pdf-root code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 11.5px; background: #f1f5f9; color: #3730a3; padding: 1px 5px; border-radius: 4px; }
    .pdf-root pre { background: #0f172a; color: #e2e8f0; padding: 12px 14px; border-radius: 8px; overflow-x: auto; font-size: 11px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
    .pdf-root pre code { background: transparent; color: inherit; padding: 0; }
    .pdf-root blockquote { margin: 10px 0; padding: 8px 14px; border-left: 3px solid #4f46e5; background: #f8fafc; color: #475569; }
    .pdf-root table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 11.5px; page-break-inside: avoid; }
    .pdf-root th, .pdf-root td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    .pdf-root th { background: #f1f5f9; font-weight: 600; }
  `;

  const rootEl = document.createElement('div');
  rootEl.className = 'pdf-root';
  rootEl.innerHTML = `${metaHeader}${sanitizedBody}`;

  container.appendChild(styleEl);
  container.appendChild(rootEl);
  document.body.appendChild(container);

  try {
    await html2pdf()
      .set({
        margin: [12, 12, 14, 12],
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      })
      .from(rootEl)
      .save();
  } finally {
    container.remove();
  }

  return filename;
}

function inlineTokensToTextRuns(tokens = [], inherited = {}) {
  const runs = [];
  for (const token of tokens) {
    if (token.type === 'text' || token.type === 'escape') {
      if (token.tokens?.length) {
        runs.push(...inlineTokensToTextRuns(token.tokens, inherited));
      } else {
        runs.push(
          new TextRun({
            text: token.text || '',
            ...inherited,
          })
        );
      }
    } else if (token.type === 'strong') {
      runs.push(...inlineTokensToTextRuns(token.tokens || [], { ...inherited, bold: true }));
    } else if (token.type === 'em') {
      runs.push(...inlineTokensToTextRuns(token.tokens || [], { ...inherited, italics: true }));
    } else if (token.type === 'codespan') {
      runs.push(
        new TextRun({
          text: token.text || '',
          font: 'Courier New',
          color: '3730A3',
          shading: {
            type: ShadingType.CLEAR,
            fill: 'F1F5F9',
          },
          ...inherited,
        })
      );
    } else if (token.type === 'link') {
      runs.push(
        ...inlineTokensToTextRuns(token.tokens || [{ type: 'text', text: token.text || token.href }], {
          ...inherited,
          color: '4F46E5',
          underline: {},
        })
      );
    } else if (token.type === 'br') {
      runs.push(new TextRun({ break: 1 }));
    } else if (token.raw) {
      runs.push(new TextRun({ text: token.raw, ...inherited }));
    }
  }
  return runs;
}

function listItemsToDocxParagraphs(items = [], ordered = false, depth = 0) {
  const paragraphs = [];
  items.forEach((item, idx) => {
    const inlineRuns = [];
    const childBlocks = [];

    for (const child of item.tokens || []) {
      if (child.type === 'text') {
        inlineRuns.push(...inlineTokensToTextRuns(child.tokens || [child]));
      } else if (child.type === 'paragraph') {
        inlineRuns.push(...inlineTokensToTextRuns(child.tokens || []));
      } else if (child.type === 'list') {
        childBlocks.push(...listItemsToDocxParagraphs(child.items, child.ordered, depth + 1));
      }
    }

    const prefix = ordered ? `${idx + 1}. ` : '• ';
    paragraphs.push(
      new Paragraph({
        children: [
          new TextRun({ text: prefix, bold: true, color: '4F46E5' }),
          ...(inlineRuns.length > 0 ? inlineRuns : [new TextRun({ text: item.text || '' })]),
        ],
        indent: { left: 360 * (depth + 1) },
        spacing: { before: 40, after: 60 },
      })
    );
    paragraphs.push(...childBlocks);
  });
  return paragraphs;
}

function markdownTokensToDocxChildren(tokens = []) {
  const children = [];

  for (const token of tokens) {
    if (token.type === 'space') continue;

    if (token.type === 'heading') {
      const levelMap = {
        1: HeadingLevel.HEADING_1,
        2: HeadingLevel.HEADING_2,
        3: HeadingLevel.HEADING_3,
        4: HeadingLevel.HEADING_4,
      };
      const runs = inlineTokensToTextRuns(token.tokens || [{ type: 'text', text: token.text }]);
      children.push(
        new Paragraph({
          heading: levelMap[token.depth] || HeadingLevel.HEADING_4,
          children: runs,
          spacing: { before: 220, after: 100 },
        })
      );
      continue;
    }

    if (token.type === 'paragraph') {
      const runs = inlineTokensToTextRuns(token.tokens || [{ type: 'text', text: token.text }]);
      children.push(
        new Paragraph({
          children: runs,
          spacing: { before: 60, after: 120 },
        })
      );
      continue;
    }

    if (token.type === 'list') {
      children.push(...listItemsToDocxParagraphs(token.items, token.ordered, 0));
      continue;
    }

    if (token.type === 'code') {
      const codeLines = String(token.text || '').split('\n');
      const codeRuns = [];
      codeLines.forEach((line, idx) => {
        codeRuns.push(
          new TextRun({
            text: line || ' ',
            font: 'Courier New',
            size: 19,
            color: '0F172A',
          })
        );
        if (idx < codeLines.length - 1) {
          codeRuns.push(new TextRun({ break: 1 }));
        }
      });

      children.push(
        new Paragraph({
          children: codeRuns,
          shading: {
            type: ShadingType.CLEAR,
            fill: 'F1F5F9',
          },
          border: {
            left: { style: BorderStyle.SINGLE, size: 12, color: '4F46E5' },
            top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
            right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
          },
          indent: { left: 160, right: 160 },
          spacing: { before: 120, after: 140 },
        })
      );
      continue;
    }

    if (token.type === 'blockquote') {
      const quoteParagraphs = markdownTokensToDocxChildren(token.tokens || []);
      for (const p of quoteParagraphs) {
        children.push(p);
      }
      continue;
    }

    if (token.type === 'table') {
      const headerCells = (token.header || []).map(
        (cell) =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
            children: [
              new Paragraph({
                children: inlineTokensToTextRuns(cell.tokens || [{ type: 'text', text: cell.text }], {
                  bold: true,
                }),
              }),
            ],
          })
      );

      const bodyRows = (token.rows || []).map(
        (row) =>
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: inlineTokensToTextRuns(
                        cell.tokens || [{ type: 'text', text: cell.text }]
                      ),
                    }),
                  ],
                })
            ),
          })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [new TableRow({ children: headerCells, tableHeader: true }), ...bodyRows],
        })
      );
      continue;
    }

    if (token.type === 'hr') {
      children.push(
        new Paragraph({
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' },
          },
          spacing: { before: 140, after: 140 },
        })
      );
    }
  }

  return children;
}

/**
 * Exports structured Word (.docx) documentation completely client-side via `docx` and `file-saver`.
 */
export async function exportAsDocx({
  markdown = '',
  repoName = 'repository',
  commitSha = '',
  branchName = 'main',
  targetDocPath = 'documentations/PROJECT_DOCS.md',
}) {
  const tokens = marked.lexer(String(markdown || ''), { gfm: true });
  const shortSha = String(commitSha || '').slice(0, 7);

  const metaParagraphs = [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      children: [
        new TextRun({
          text: `${repoName} — Project Documentation`,
          bold: true,
          size: 32,
          color: '0F172A',
        }),
      ],
      spacing: { after: 60 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated by DocSync AI  |  Branch: ${branchName}${shortSha ? `  |  Commit: ${shortSha}` : ''}  |  Source: ${targetDocPath}`,
          size: 18,
          color: '64748B',
          font: 'Courier New',
        }),
      ],
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E2E8F0' },
      },
      spacing: { after: 220 },
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [...metaParagraphs, ...markdownTokensToDocxChildren(tokens)],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const filename = buildExportFilename({ repoName, commitSha, extension: 'docx' });
  saveAs(blob, filename);
  return filename;
}
