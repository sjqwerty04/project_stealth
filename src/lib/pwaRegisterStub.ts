type NeedRefresh = [boolean, (value: boolean) => void];

/** iOS builds do not register a service worker. The web build uses vite-plugin-pwa instead. */
export function useRegisterSW(_options?: { onRegisterError?: (error: unknown) => void }) {
  const needRefresh: NeedRefresh = [false, () => {}];
  return {
    needRefresh,
    offlineReady: [false, () => {}] as NeedRefresh,
    updateServiceWorker: async (_reloadPage?: boolean) => {},
  };
}
