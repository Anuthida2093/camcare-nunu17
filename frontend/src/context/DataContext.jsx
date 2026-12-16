import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import { listProfiles, listNotifications, markNotificationsRead, deleteNotifications } from '../lib/api';

const DataContext = createContext(null);

/** Shared data for signed-in users: visible profiles + live notifications. */
export function DataProvider({ children }) {
  const { profile, role } = useAuth();
  const [profiles, setProfiles] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const uid = profile?.id;

  const refreshProfiles = useCallback(async () => {
    if (!role) return;
    try { setProfiles(await listProfiles()); } catch { /* RLS limits visibility; ignore */ }
  }, [role]);

  const refreshNotifications = useCallback(async () => {
    if (!role) return;
    try { setNotifications(await listNotifications()); } catch { /* ignore */ }
  }, [role]);

  useEffect(() => {
    if (!uid || !role) { setProfiles([]); setNotifications([]); return undefined; }
    refreshProfiles();
    refreshNotifications();
    const channel = supabase
      .channel(`notif-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${uid}` }, (payload) => {
        setNotifications((list) => {
          if (payload.eventType === 'INSERT') return [payload.new, ...list.filter((n) => n.id !== payload.new.id)];
          if (payload.eventType === 'UPDATE') return list.map((n) => (n.id === payload.new.id ? payload.new : n));
          if (payload.eventType === 'DELETE') return list.filter((n) => n.id !== payload.old.id);
          return list;
        });
      })
      .subscribe();
    // fallback refresh in case realtime is not enabled on the project
    const t = setInterval(refreshNotifications, 60000);
    return () => { clearInterval(t); supabase.removeChannel(channel); };
  }, [uid, role, refreshProfiles, refreshNotifications]);

  const markRead = useCallback(async (ids) => {
    const unread = ids.filter((id) => notifications.find((n) => n.id === id && !n.is_read));
    if (!unread.length) return;
    setNotifications((l) => l.map((n) => (unread.includes(n.id) ? { ...n, is_read: true } : n)));
    await markNotificationsRead(unread);
  }, [notifications]);

  const markModuleRead = useCallback((module) => {
    const ids = notifications.filter((n) => !n.is_read && n.entity_type === module).map((n) => n.id);
    if (ids.length) markRead(ids).catch(() => {});
  }, [notifications, markRead]);

  const removeNotifications = useCallback(async (ids) => {
    setNotifications((l) => l.filter((n) => !ids.includes(n.id)));
    await deleteNotifications(ids);
  }, []);

  const value = useMemo(() => {
    const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
    return {
      profiles,
      profileName: (id) => (id ? byId[id]?.full_name || byId[id]?.username || '—' : '-'),
      assignableStaff: profiles.filter((p) => p.status === 'active' && ['employee', 'admin', 'superadmin'].includes(p.role)),
      refreshProfiles,
      notifications,
      unreadCount: notifications.filter((n) => !n.is_read).length,
      refreshNotifications, markRead, markModuleRead, removeNotifications,
    };
  }, [profiles, notifications, refreshProfiles, refreshNotifications, markRead, markModuleRead, removeNotifications]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export const useData = () => useContext(DataContext);
