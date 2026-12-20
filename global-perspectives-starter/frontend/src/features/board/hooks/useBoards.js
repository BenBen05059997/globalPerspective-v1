import { useCallback, useEffect, useState } from 'react';
import { reportFetchError } from '@/shared/api/errorSink';
import { callBoard } from '@/features/board/lib/boardApi.js';

export function useBoards(enabled) {
  const [boards, setBoards] = useState([]);
  const [loading, setLoading] = useState(false);
  const [settled, setSettled] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await callBoard('list_boards');
      setBoards(Array.isArray(list) ? list : []);
    } catch (err) {
      reportFetchError('board-list', err);
      setBoards([]);
    } finally {
      setSettled(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled) { setBoards([]); setSettled(false); return undefined; }
    let live = true;
    setLoading(true);
    refresh().finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [enabled, refresh]);

  const create = useCallback(async (name) => {
    const board = await callBoard('create_board', { name });
    await refresh();
    return board;
  }, [refresh]);

  const fork = useCallback(async (presetId) => {
    const board = await callBoard('fork_preset', { presetId });
    await refresh();
    return board;
  }, [refresh]);

  const remove = useCallback(async (boardId) => {
    await callBoard('delete_board', { boardId });
    await refresh();
  }, [refresh]);

  return { boards, loading, settled, refresh, create, fork, remove };
}
