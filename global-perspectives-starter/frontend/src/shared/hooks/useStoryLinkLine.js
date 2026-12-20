import { useMemo } from 'react';
import { useLinksView, useLinksViews } from '@/shared/api/linksView.js';
import { pickLinkLine } from '@/shared/lib/linkLine.js';

export function useStoryLinkLine(id, aliasIds = []) {
  const own = useLinksView(id);
  const others = [...new Set((aliasIds || []).filter((a) => a && a !== id))];
  const rest = useLinksViews(others);
  return useMemo(
    () => pickLinkLine([id, ...others], [own.data, ...(rest.data || [])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, others.join(','), own.data, rest.data],
  );
}
