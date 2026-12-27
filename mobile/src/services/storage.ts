import { Platform } from 'react-native';

const ACCESS_KEY = 'varlikpulse_access_token';
const REFRESH_KEY = 'varlikpulse_refresh_token';

/**
 * Hardware-backed encrypted token storage on iOS (Keychain) & Android (EncryptedSharedPreferences)
 * via expo-secure-store, with safe browser storage fallback on Web.
 */
async function getSecureStore() {
  if (Platform.OS === 'web') return null;
  try {
    return await import('expo-secure-store');
  } catch {
    return null;
  }
}

export const tokenStorage = {
  async getTokens(): Promise<{ accessToken: string | null; refreshToken: string | null }> {
    if (Platform.OS === 'web') {
      try {
        return {
          accessToken: window.localStorage.getItem(ACCESS_KEY),
          refreshToken: window.localStorage.getItem(REFRESH_KEY),
        };
      } catch {
        return { accessToken: null, refreshToken: null };
      }
    }
    const store = await getSecureStore();
    if (!store) return { accessToken: null, refreshToken: null };
    const [accessToken, refreshToken] = await Promise.all([
      store.getItemAsync(ACCESS_KEY),
      store.getItemAsync(REFRESH_KEY),
    ]);
    return { accessToken, refreshToken };
  },

  async setTokens(accessToken: string, refreshToken: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.setItem(ACCESS_KEY, accessToken);
        window.localStorage.setItem(REFRESH_KEY, refreshToken);
      } catch {
        // ignore storage quota errors
      }
      return;
    }
    const store = await getSecureStore();
    if (!store) return;
    await Promise.all([
      store.setItemAsync(ACCESS_KEY, accessToken),
      store.setItemAsync(REFRESH_KEY, refreshToken),
    ]);
  },

  async clearTokens(): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.removeItem(ACCESS_KEY);
        window.localStorage.removeItem(REFRESH_KEY);
      } catch {
        // ignore
      }
      return;
    }
    const store = await getSecureStore();
    if (!store) return;
    await Promise.all([
      store.deleteItemAsync(ACCESS_KEY).catch(() => {}),
      store.deleteItemAsync(REFRESH_KEY).catch(() => {}),
    ]);
  },
};
