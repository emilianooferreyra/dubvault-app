import { useEffect, useEffectEvent, useRef, useState } from 'react';

type Page = { items: unknown[]; next_cursor?: string | null };

type State<P extends Page> = {
  key: string;
  first: P | null;
  items: P['items'];
  cursor: string | null;
  loading: boolean;
  error: string | null;
};

const fresh = <P extends Page>(key: string): State<P> => ({
  key,
  first: null,
  items: [],
  cursor: null,
  loading: true,
  error: null,
});

// Loads a cursor-paginated list: the first page on mount and whenever key
// changes, the next one when more() is called.
export function usePages<P extends Page>(key: string, fetchPage: (cursor?: string) => Promise<P>) {
  const [state, setState] = useState<State<P>>(() => fresh(key));
  // Answers for an older key or a superseded request are dropped.
  const request = useRef(0);

  if (state.key !== key) setState(fresh(key));

  const fetchFor = useEffectEvent(fetchPage);

  const apply = (id: number, cursor: string | undefined, result: Promise<P>) =>
    result.then(
      (page) => {
        if (id !== request.current) return;
        setState((s) => ({
          ...s,
          first: cursor ? s.first : page,
          items: cursor ? [...s.items, ...page.items] : page.items,
          cursor: page.next_cursor ?? null,
          loading: false,
        }));
      },
      (e: unknown) => {
        if (id !== request.current) return;
        setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }));
      },
    );

  useEffect(() => {
    const id = ++request.current;
    apply(id, undefined, fetchFor());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const load = (cursor?: string) => {
    const id = ++request.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    apply(id, cursor, fetchPage(cursor));
  };

  return {
    first: state.first,
    items: state.items as P['items'],
    // Cursor of the next page not loaded yet, null when the list is complete.
    cursor: state.cursor,
    loading: state.loading,
    error: state.error,
    more: () => {
      if (state.cursor && !state.loading) load(state.cursor);
    },
    retry: () => load(state.items.length ? (state.cursor ?? undefined) : undefined),
  };
}
