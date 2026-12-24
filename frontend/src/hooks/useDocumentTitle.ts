import { useEffect } from 'react';

const BASE_TITLE = 'CommerceCore';

/**
 * Sets the browser tab title for a page. Screen readers announce the document
 * title when the page changes, so a specific title helps people know where they
 * are.
 */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} | ${BASE_TITLE}` : BASE_TITLE;
  }, [title]);
}
