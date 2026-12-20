export const STATIC_BOOT_ID = 'gp-boot';

let fullBootInProgress = false;

export function removeStaticBoot() {
  if (typeof document === 'undefined') return;
  const node = document.getElementById(STATIC_BOOT_ID);
  if (!node) return;
  if (node.classList.contains('gp-boot--full')) fullBootInProgress = true;
  node.remove();
}

export function bootWaitedMs() {
  return fullBootInProgress && typeof performance !== 'undefined' ? performance.now() : 0;
}

export function endFullBoot() { fullBootInProgress = false; }
