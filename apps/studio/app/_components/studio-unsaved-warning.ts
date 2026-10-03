'use client';
import { useEffect } from 'react';

export function confirmUnsavedNavigation(): boolean {
  return document.dispatchEvent(new Event('studio-before-selection', { cancelable: true }));
}

export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const selection = (event: Event) => {
      if (!window.confirm('还有未保存的输入，确定离开？')) event.preventDefault();
    };
    const navigate = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link && link.getAttribute('href')?.charAt(0) !== '#' && !confirmUnsavedNavigation())
        event.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    document.addEventListener('click', navigate, true);
    document.addEventListener('studio-before-selection', selection);
    return () => {
      window.removeEventListener('beforeunload', unload);
      document.removeEventListener('click', navigate, true);
      document.removeEventListener('studio-before-selection', selection);
    };
  }, [dirty]);
}
