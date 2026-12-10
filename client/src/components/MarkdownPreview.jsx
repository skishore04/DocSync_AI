import { useId, useMemo, useRef } from 'react';
import { FileText } from 'lucide-react';
import { addDocumentHeadingIds, renderSanitizedDocHtml } from '../utils/markdownHelper.js';
import { EmptyState } from './WorkspaceUI.jsx';

export function MarkdownPreview({ content = '', className = 'doc-prose', outline = false }) {
  const instance = useId();
  const documentRef = useRef(null);
  const { html, headings } = useMemo(() => {
    const template = document.createElement('template');
    template.innerHTML = renderSanitizedDocHtml(content);
    const headings = [];
    if (outline) {
      addDocumentHeadingIds(template.content);
      template.content.querySelectorAll('h1, h2, h3').forEach((heading, index) => {
        const id = `${instance}-heading-${index}`;
        heading.dataset.outlineTarget = id;
        heading.tabIndex = -1;
        headings.push({ id, text: heading.textContent, level: heading.tagName });
      });
    }
    template.content.querySelectorAll('table').forEach((table) => {
      const container = document.createElement('div');
      container.className = 'doc-table-scroll';
      container.tabIndex = 0;
      container.setAttribute('role', 'region');
      container.setAttribute('aria-label', 'Document table');
      table.before(container);
      container.append(table);
    });
    return { html: template.innerHTML, headings };
  }, [content, outline, instance]);

  if (!html) return <EmptyState icon={FileText} title="No document to preview" />;

  const preview = <div ref={documentRef} className={className} dangerouslySetInnerHTML={{ __html: html }} />;
  if (!headings.length) return preview;

  return (
    <div className="html-preview-layout">
      <nav className="document-outline" aria-label="Document outline">
        <h3>On this page</h3>
        <ul>
          {headings.map(({ id, text, level }, index) => (
            <li key={id} className={`outline-${level.toLowerCase()}`}>
              <button className="text-link" type="button" onClick={() => {
                const heading = documentRef.current?.querySelectorAll('h1, h2, h3')[index];
                heading?.focus({ preventScroll: true });
                heading?.scrollIntoView({ block: 'start' });
              }}>{text}</button>
            </li>
          ))}
        </ul>
      </nav>
      {preview}
    </div>
  );
}
