import { useEffect, useState } from 'react';
import { reportFetchError } from '@/shared/api/errorSink';
import { fetchThemesIndex } from '@/features/board/lib/recordViews.js';

export function useThemes() {
  const [state, setState] = useState({ themes: [], loading: true, failed: false });
  useEffect(() => {
    let live = true;
    fetchThemesIndex()
      .then((index) => { if (live) setState({ themes: Array.isArray(index?.themes) ? index.themes : [], loading: false, failed: false }); })
      .catch((err) => { reportFetchError('board-themes', err); if (live) setState({ themes: [], loading: false, failed: true }); });
    return () => { live = false; };
  }, []);
  return state;
}
