import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The full Vitest run evaluates many jsdom files in parallel. On busy machines
// a render or route transition can wait more than the 1s default before the
// next assertion runs, so give async queries a little more headroom without
// changing what any test asserts.
configure({ asyncUtilTimeout: 3000 });

// React Testing Library unmounts components automatically only when Vitest
// globals are enabled. This project uses explicit imports, so cleanup is
// registered here instead.
afterEach(() => {
  cleanup();
});

// jsdom does not implement scrolling, but ScrollToTop calls it on navigation.
Object.defineProperty(window, 'scrollTo', {
  value: () => undefined,
  writable: true,
});

// jsdom does not implement the native <dialog> methods used by Modal and
// NavDrawer. This small shim lets those components open and close in tests.
if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(
      this: HTMLDialogElement,
    ) {
      this.setAttribute('open', '');
    };
  }

  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}
