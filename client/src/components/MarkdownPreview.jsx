import { useMemo } from 'react';
import { renderSanitizedDocHtml } from '../utils/markdownHelper.js';

/**
 * Renders Markdown safely using `marked` + `DOMPurify.sanitize()`.
 */
export function MarkdownPreview({ content = '', className = 'doc-prose p-6 sm:p-8 max-w-4xl' }) {
  const sanitizedHtml = useMemo(() => renderSanitizedDocHtml(content), [content]);

  if (!sanitizedHtml) {
    return (
      <div className="p-8 text-center text-xs text-slate-400 dark:text-zinc-500">
        No Markdown content to preview.
      </div>
    );
  }

  return <div className={className} dangerouslySetInnerHTML={{ __html: sanitizedHtml }} />;
}
