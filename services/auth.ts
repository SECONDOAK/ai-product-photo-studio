// Sign-in for full access: a magic link from Supabase (shared Second Oak
// project, where nobody can sign themselves up). Who may use Shotlab beyond
// the free tier is decided by the Gemini proxy, not here: it checks the
// signed-in email against its own allowlist.

import { createClient, Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

const SUPABASE_URL = 'https://rncdlnjnuratqxszuque.supabase.co';
// Publishable key: safe in the browser, row-level security applies
const SUPABASE_KEY = 'sb_publishable_v-YdJzUsVEqpsxiME76hBA_PVkx2CLF';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    // Own key so signing in or out here doesn't touch the other Second Oak tools on the same domain
    storageKey: 'shotlab-auth',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Back to this page (secondoak.se/ai-product-photo-studio/ or localhost in dev)
const redirectUrl = () => window.location.origin + window.location.pathname;

/** Sends a sign-in link. Only existing accounts get one; nobody is created. */
export async function sendMagicLink(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: redirectUrl(), shouldCreateUser: false },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/** Access token for the proxy, or null when signed out. */
export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Current session; undefined while it is still being read. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}
