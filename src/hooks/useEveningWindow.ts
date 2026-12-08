/**
 * useEveningWindow — true from 5 PM to midnight (lib/tomorrowOnHome).
 *
 * Flips on its own at 5 PM and at midnight while the app stays open, and
 * re-checks when the app comes back to the foreground (timers don't run while
 * it's suspended).
 *
 * DEV TOOL: EXPO_PUBLIC_DEV_EVENING=true npx expo start --clear keeps it true
 * at any hour, for checking the evening card. Read only under __DEV__, so a
 * release build ignores it even if it's set.
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { isEvening, msUntilEveningChange } from '../lib/tomorrowOnHome';

const FORCED_EVENING = __DEV__ && process.env.EXPO_PUBLIC_DEV_EVENING === 'true';

export function useEveningWindow(): boolean {
  const [evening, setEvening] = useState(() => FORCED_EVENING || isEvening());

  useEffect(() => {
    if (FORCED_EVENING) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      if (timer) clearTimeout(timer);
      const now = new Date();
      setEvening(isEvening(now));
      timer = setTimeout(sync, msUntilEveningChange(now));
    };
    sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sync();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return evening;
}
