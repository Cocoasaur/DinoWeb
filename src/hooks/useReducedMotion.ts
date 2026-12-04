import { useSyncExternalStore } from 'react';

const query = '(prefers-reduced-motion: reduce)';
const subscribe = (notify: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', notify);
    return () => media.removeEventListener('change', notify);
};
const getSnapshot = () => window.matchMedia(query).matches;

export function useReducedMotion(): boolean {
    return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
