import { useEffect, useState } from 'preact/hooks';

/** A phone, or a window zoomed to 200%. The same condition is in `style.css`. */
export const COMPACT = '(max-width: 760px), (max-height: 500px)';

export function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => { setMatches(media.matches); };
    media.addEventListener('change', update);
    return () => { media.removeEventListener('change', update); };
  }, [query]);
  return matches;
}
