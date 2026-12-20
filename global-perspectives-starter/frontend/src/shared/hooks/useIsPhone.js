import { useEffect, useState } from 'react';

export const PHONE_BREAKPOINT = 900;

export function useIsPhone(breakpoint = PHONE_BREAKPOINT) {
  const [isPhone, setIsPhone] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : false
  ));
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsPhone(window.innerWidth < breakpoint);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return isPhone;
}

export default useIsPhone;
