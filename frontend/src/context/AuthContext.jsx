import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { toAuthEmail, normalizeUsername } from '../lib/username';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [loadedFor, setLoadedFor] = useState(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setSessionReady(true);
    });
    // keep the callback synchronous (Supabase recommendation)
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  const loadProfile = useCallback(async (uid) => {
    const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) throw error;
    setProfile(data);
    return data;
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!sessionReady) return;
    if (!userId) { setProfile(null); setLoading(false); return; }
    setLoading(true);
    loadProfile(userId).catch(() => setProfile(null)).finally(() => { setLoadedFor(userId); setLoading(false); });
  }, [userId, loadProfile, sessionReady]);

  const signIn = useCallback(async (username, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: toAuthEmail(username), password });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async ({ username, fullName, password, requestedRole }) => {
    const u = normalizeUsername(username);
    const { data, error } = await supabase.auth.signUp({
      email: toAuthEmail(u),
      password,
      options: { data: { username: u, full_name: fullName.trim(), requested_role: requestedRole } },
    });
    if (error) throw error;
    // Supabase returns a user with no identities when the email already exists
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('User already registered');
    }
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  const value = useMemo(() => {
    const role = profile?.status === 'active' ? profile.role : null;
    const isAdmin = role === 'admin' || role === 'superadmin';
    const isStaff = isAdmin || role === 'employee';
    return {
      session, profile, role, isAdmin, isStaff,
      // true until the session is known and the matching profile has been fetched
      loading: loading || !sessionReady || (!!userId && loadedFor !== userId),
      isSuper: role === 'superadmin',
      isEmployee: role === 'employee',
      canModule: (m) => isStaff || (role === 'user' && (profile?.permissions || []).includes(m)),
      signIn, signUp, signOut,
      refreshProfile: () => (userId ? loadProfile(userId) : null),
    };
  }, [session, profile, loading, sessionReady, loadedFor, signIn, signUp, signOut, userId, loadProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
