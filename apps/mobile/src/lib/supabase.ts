/**
 * Mobile Supabase client factory with React Native auth persistence settings.
 * This file is the single source of truth for Expo env-based connectivity.
 */
import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAtlasSupabaseClient, hasSupabaseConfig } from "@atlas/shared";
import { fetch as expoFetch } from "expo/fetch";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createSessionStorage } from "./sessionStorage";

const supabaseConfig = {
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  publishableKey:
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  allowLocalHttp: __DEV__,
};

export const hasMobileSupabaseConfig = hasSupabaseConfig(supabaseConfig);

const webSession = new Map<string, string>();
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const storage = createSessionStorage(Platform.OS === "web" ? {
  getItem: async (key) => webSession.get(key) ?? null,
  setItem: async (key, value) => { webSession.set(key, value); },
  removeItem: async (key) => { webSession.delete(key); },
} : {
  getItem: (key) => SecureStore.getItemAsync(key, secureOptions),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, secureOptions),
  removeItem: (key) => SecureStore.deleteItemAsync(key, secureOptions),
}, AsyncStorage);

export const supabase = createAtlasSupabaseClient(supabaseConfig, {
  // Expo's native transport honors redirect:error on both Android and iOS.
  global: Platform.OS === "web" ? undefined : {
    fetch: (input, init) => {
      const request = typeof input !== "string" && "url" in input ? input : undefined;
      return expoFetch(request?.url ?? String(input), {
        method: init?.method ?? request?.method,
        headers: init?.headers ?? request?.headers,
        body: init?.body ?? request?.body ?? undefined,
        signal: init?.signal ?? request?.signal ?? undefined,
        credentials: "omit", redirect: "error",
      });
    },
  },
  auth: {
    storage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
