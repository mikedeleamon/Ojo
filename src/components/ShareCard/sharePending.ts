/**
 * sharePending — lets a card inside ShareToInstagramSheet say it isn't ready
 * to be captured yet (the clear sticker cutting its pieces out), so the sheet
 * shows "Preparing…" instead of sharing a half-drawn card.
 */

import { createContext, useContext, useEffect, useId } from 'react';

type ReportPending = (key: string, pending: boolean) => void;

export const SharePendingContext = createContext<ReportPending>(() => {});

/** While `pending` is true the enclosing share sheet holds its share buttons. */
export function useSharePending(pending: boolean): void {
  const report = useContext(SharePendingContext);
  const key = useId();
  useEffect(() => {
    report(key, pending);
    return () => report(key, false);
  }, [report, key, pending]);
}
