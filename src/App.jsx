import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import { supabase, isUsingMock, fetchAll } from './supabaseClient';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Clients from './components/Clients';
import TaskTracker from './components/TaskTracker';
import ContentCalendar from './components/ContentCalendar';
import DailyUpdates from './components/DailyUpdates';
import DeliveredWork from './components/DeliveredWork';
import TeamMembers from './components/TeamMembers';
import ManageRoles from './components/ManageRoles';
import SetupSettings from './components/SetupSettings';
import WorkHours from './components/WorkHours';
import AttendanceMark from './components/AttendanceMark';
import Finance from './components/Finance';
import Invoices from './components/Invoices';
import ClockReminder from './components/ClockReminder';
import UpdateBanner from './components/UpdateBanner';
import DesktopUpdate from './components/DesktopUpdate';
import MyPayslips from './components/MyPayslips';
import Letters from './components/Letters';
import { CONTENT_FIELD_RE } from './contentCalendarUtils';
import { splitWorkedMinutes, isHoliday, getClosingTime, todayStr, OFFICE_OPEN_TIME } from './workHours';

import {
  LayoutDashboard,
  Layers,
  Send,
  FileCheck,
  Settings,
  LogOut,
  Cpu,
  User,
  Users,
  Calendar,
  Shield,
  ShieldAlert,
  Menu,
  X,
  Clock,
  CalendarCheck,
  Wallet,
  FileText,
  Receipt,
  Mail
} from 'lucide-react';

const sidebarTranslations = {
  en: {
    dashboard: "Dashboard",
    clients: "Clients Registry",
    tasks: "Task Board",
    calendar: "Content Calendar",
    updates: "EOD Updates",
    deliveries: "Final Deliveries",
    workHours: "Work Hours",
    attendance: "Attendance",
    finance: "Company Finance",
    invoices: "Invoices & Quotations",
    payslips: "My Payslips",
    team: "Team Members",
    roles: "Manage Roles",
    settings: "System Settings",
    signOut: "Sign Out",
    offlineSandbox: "Offline Sandbox: Synced to local browser. Add Supabase keys to .env to connect."
  },
  si: {
    dashboard: "පාලන පුවරුව",
    clients: "සේවාදායකයින්",
    tasks: "කාර්ය මණ්ඩලය",
    calendar: "දින දර්ශනය",
    updates: "EOD යාවත්කාලීන",
    deliveries: "භාරදීම්",
    workHours: "වැඩ කරන වේලාවන්",
    attendance: "පැමිණීම",
    finance: "සමාගමේ ගිණුම්කරණය",
    invoices: "ඉන්වොයිස් සහ මිල ගණන්",
    payslips: "මගේ වැටුප් පත්‍රිකා",
    team: "කණ්ඩායම් සාමාජිකයින්",
    roles: "අවසර කළමනාකරණය",
    settings: "පද්ධති සැකසුම්",
    signOut: "පද්ධතියෙන් ඉවත් වන්න",
    offlineSandbox: "නොබැඳි Sandbox: බ්‍රව්සරයට සුරැකේ. සජීවී Supabase සඳහා .env යාවත්කාලීන කරන්න."
  },
  ta: {
    dashboard: "டாஷ்போர்டு",
    clients: "வாடிக்கையாளர்கள்",
    tasks: "பணிகள் வாரியம்",
    calendar: "உள்ளடக்க காலெண்டர்",
    updates: "தினசரி புதுப்பிப்புகள்",
    deliveries: "இறுதி வழங்கல்கள்",
    workHours: "பணி நேரங்கள்",
    attendance: "வருகைப் பதிவு",
    finance: "நிறுவன நிதி",
    invoices: "விலைப்பட்டியல்கள்",
    payslips: "எனது சம்பளச் சீட்டுகள்",
    team: "குழு உறுப்பினர்கள்",
    roles: "பாத்திர நிர்வாகம்",
    settings: "அமைப்புகள்",
    signOut: "வெளியேறு",
    offlineSandbox: "ஆஃப்லைன் சாண்ட்பாக்ஸ்: உலாவியில் சேமிக்கப்பட்டது. சජீவ Supabase ஐ இணைக்க .env ஐ திருத்தவும்."
  }
};

// Only this account may ever hold the 'Developer' role (full-control, hidden from
// Admin and everyone else). 'SMM & Developer' is an unrelated, normal-tier employee
// role (Web Developer) and is not affected by this restriction.
const DEVELOPER_OWNER_EMAIL = 'capcutproforeveryone@gmail.com';

// 'Accountant' is the legacy name of the 'Coordinator & Accountant' role. Treat any
// profile still stored with the old value as the new role so access checks work.
const normalizeProfileRole = (profile) => (
  profile && profile.role === 'Accountant' ? { ...profile, role: 'Coordinator & Accountant' } : profile
);

const guardDeveloperRole = (role, email) => {
  if (role === 'Developer' && (email || '').toLowerCase() !== DEVELOPER_OWNER_EMAIL) {
    console.warn(`Blocked assigning 'Developer' role to ${email} — reserved for ${DEVELOPER_OWNER_EMAIL}.`);
    return 'Employee';
  }
  return role;
};

// Before supabase_add_content_calendar_fields.sql is run, Supabase rejects the new
// content columns with "Could not find the 'caption' column ...": say what to do about it.
const contentSaveError = (err) => (
  /column|schema cache/i.test(err?.message || '') && CONTENT_FIELD_RE.test(err.message)
    ? 'Content fields are not set up in the database yet. Run supabase_setup_everything.sql in the Supabase SQL Editor, then try again.'
    : err?.message
);

// Supabase reports failures in the result instead of throwing, so writes are checked here and
// shown to the user rather than silently doing nothing.
const check = async (request) => {
  const { error } = await request;
  if (error) throw error;
};
const reportFailure = (action, err) => {
  console.error(`${action} failed:`, err);
  alert(`${action} failed: ${err?.message || 'unknown error'}`);
  return { success: false, error: err?.message };
};

export default function App() {
  const [sessionUser, setSessionUser] = useState(null);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [activeView, setActiveView] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  
  // Database tables states
  const [profiles, setProfiles] = useState([]);
  const [clients, setClients] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [dailyUpdates, setDailyUpdates] = useState([]);
  const [deliveredWork, setDeliveredWork] = useState([]);
  const [timeLogs, setTimeLogs] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [invoicesError, setInvoicesError] = useState('');
  const [monthlyPlans, setMonthlyPlans] = useState([]);
  
  const [globalSettings, setGlobalSettings] = useState({
    language: 'en',
    theme: 'dark',
    font_size: 'normal',
    primary_color: '#d4af37'
  });
  
  const [loading, setLoading] = useState(true);
  // Set when the server could not be reached while signing in: shows a retry screen.
  const [connectionError, setConnectionError] = useState('');

  // Whether the Gemini key exists on the server (+ masked tail for the Developer). The key itself never reaches the browser.
  const [geminiStatus, setGeminiStatus] = useState({ configured: true, masked: '' });

  const lang = currentUserProfile?.language || globalSettings?.language || 'en';
  const sbT = sidebarTranslations[lang] || sidebarTranslations.en;

  // Authenticate and load session
  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (data?.user) {
          setSessionUser(data.user);
          await loadUserProfile(data.user.id, data.user.email);
        } else {
          // A network failure is not a sign-out: offer a retry instead of the login form.
          if (error?.name === 'AuthRetryableFetchError') setConnectionError(error.message || 'No response');
          setLoading(false);
        }
      } catch (err) {
        console.error('Auth initialisation failed:', err);
        setConnectionError(err?.message || 'No response');
        setLoading(false);
      }
    };
    initAuth();

    // Session ended elsewhere (signed out in another tab, refresh token expired/revoked):
    // return to the login screen instead of leaving a dead, half-working dashboard.
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setSessionUser(null);
        setCurrentUserProfile(null);
        setActiveView('dashboard');
      }
    });
    return () => authListener?.subscription?.unsubscribe();
  }, []);

  // Presence heartbeat: keep this user's last_seen fresh while the app is open
  // (used by the Developer-only Online/Last Seen column in Manage Roles).
  useEffect(() => {
    if (!currentUserProfile?.id) return;

    const beat = async () => {
      try {
        await supabase
          .from('profiles')
          .update({ last_seen: new Date().toISOString() })
          .eq('id', currentUserProfile.id);
      } catch (err) {
        console.error('Presence heartbeat failed:', err);
      }
    };

    beat();
    const interval = setInterval(beat, 60000);
    return () => clearInterval(interval);
  }, [currentUserProfile?.id]);

  // Time clock housekeeping, once per day per user:
  //  1. close sessions left open on earlier days (at that day's closing time), and
  //  2. start today's session automatically at 08:30 on working days (Mon-Sat) unless
  //     the day is a holiday, the employee already has a session, or they are marked away.
  // The employee can still Stop and Start again from the dashboard clock.
  const timeLogsRef = useRef(timeLogs);
  timeLogsRef.current = timeLogs;
  const clockSyncedDayRef = useRef('');
  // Never auto-start a session before the existing ones have actually been read.
  const timeLogsLoadedRef = useRef(false);

  useEffect(() => {
    if (loading || !currentUserProfile?.id || currentUserProfile.role === 'Developer') return;

    const userId = currentUserProfile.id;
    const localISO = (dateStr, hhmm) => new Date(`${dateStr}T${hhmm}:00`).toISOString();

    const syncClock = async () => {
      const today = todayStr();
      if (clockSyncedDayRef.current === today) return;
      if (!timeLogsLoadedRef.current) return;
      if (new Date() < new Date(`${today}T${OFFICE_OPEN_TIME}:00`)) return; // wait for 08:30
      clockSyncedDayRef.current = today;

      try {
        const myLogs = timeLogsRef.current.filter(l => l.user_id === userId);

        for (const log of myLogs.filter(l => !l.clock_out && l.work_date < today)) {
          const clockIn = new Date(log.clock_in);
          let closeAt = new Date(localISO(log.work_date, getClosingTime(log.work_date) || '17:00'));
          if (closeAt < clockIn) closeAt = clockIn;
          const split = splitWorkedMinutes(log.clock_in, closeAt.toISOString(), log.work_date, !!log.ot_enabled);
          await supabase.from('time_logs').update({
            clock_out: closeAt.toISOString(),
            regular_minutes: split.regularMinutes,
            overtime_minutes: split.overtimeMinutes,
            is_holiday: isHoliday(log.work_date),
            auto_closed: true
          }).eq('id', log.id);
        }

        // Starting at 08:30 only makes sense during office hours; opening the app after
        // closing time must not backdate a full day of overtime.
        const closing = getClosingTime(today);
        const beforeClosing = !!closing && new Date() < new Date(`${today}T${closing}:00`);
        const hasSessionToday = myLogs.some(l => l.work_date === today);
        if (!hasSessionToday && !isHoliday(today) && beforeClosing) {
          const { data: markRows } = await supabase.from('attendance_marks').select('*').eq('employee_id', userId);
          const markedAway = (markRows || []).some(m =>
            String(m.work_date).substring(0, 10) === today && m.status !== 'Present'
          );
          if (!markedAway) {
            await supabase.from('time_logs').insert({
              user_id: userId,
              employee_name: currentUserProfile.full_name,
              work_date: today,
              clock_in: localISO(today, OFFICE_OPEN_TIME),
              clock_out: null,
              source: 'auto'
            });
          }
        }
        await refreshData();
      } catch (err) {
        console.error('Time clock sync failed:', err);
      }
    };

    syncClock();
    const interval = setInterval(syncClock, 60000);
    return () => clearInterval(interval);
  }, [loading, currentUserProfile?.id]);

  // Stop the work timer automatically when the PC is turned off (or sleeps):
  //  - while the app runs it writes an "alive" timestamp every 15 s; if the app starts (or
  //    wakes up) and finds the timestamp is stale while a timer is still open, the PC was
  //    off, so the session is closed at that last alive time;
  //  - the desktop app also reports shutdown / sleep right away so the timer stops at once.
  const handleClockOutRef = useRef(null);
  const aliveKey = currentUserProfile?.id ? `gloma_alive_${currentUserProfile.id}` : '';

  useEffect(() => {
    if (loading || !aliveKey) return;
    const userId = currentUserProfile.id;
    const GAP_MS = 5 * 60 * 1000;

    const readAlive = () => {
      try { return Number(localStorage.getItem(aliveKey)) || 0; } catch { return 0; }
    };
    const writeAlive = (ms) => {
      try { localStorage.setItem(aliveKey, String(ms)); } catch { /* storage blocked: skip */ }
    };
    const openLog = () => timeLogsRef.current.find(l => l.user_id === userId && !l.clock_out);

    const stopAt = async (atMs) => {
      const log = openLog();
      if (!log || !handleClockOutRef.current) return;
      await handleClockOutRef.current(log.id, new Date(atMs).toISOString());
    };

    const tick = async () => {
      const last = readAlive();
      const now = Date.now();
      if (last && now - last > GAP_MS) {
        // The app was not running for a while: the PC was off or asleep.
        writeAlive(now);
        const log = openLog();
        if (log && last > new Date(log.clock_in).getTime()) await stopAt(last);
        return;
      }
      writeAlive(now);
    };

    tick();
    const interval = setInterval(tick, 15000);

    let offDesktop;
    if (window.glomaDesktop && window.glomaDesktop.onPcOff) {
      offDesktop = window.glomaDesktop.onPcOff(() => { stopAt(Date.now()); });
    }
    return () => {
      clearInterval(interval);
      if (offDesktop) offDesktop();
    };
  }, [loading, aliveKey]);

  const applyVisualSettings = (settings) => {
    if (!settings) return;
    
    // Theme Mode
    if (settings.theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }

    // Font Scale
    document.body.classList.remove('font-small', 'font-normal', 'font-large');
    if (settings.font_size === 'small') {
      document.body.classList.add('font-small');
    } else if (settings.font_size === 'large') {
      document.body.classList.add('font-large');
    } else {
      document.body.classList.add('font-normal');
    }

    // Primary accent color
    if (settings.primary_color) {
      document.documentElement.style.setProperty('--color-gold', settings.primary_color);
    }
  };

  const loadUserProfile = async (userId, email) => {
    try {
      let { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId);

      // Never guess the role when the lookup itself failed (server down or timed out).
      if (error) throw error;

      if (data && data.length > 0) {
        setCurrentUserProfile(normalizeProfileRole(data[0]));
      } else {
        const fallbackProfile = {
          id: userId,
          email: email,
          full_name: email.split('@')[0],
          role: email === 'capcutproforeveryone@gmail.com' ? 'Developer' : 'Employee'
        };
        setCurrentUserProfile(fallbackProfile);
      }
      
      // Load configurations
      const { data: sData } = await supabase.from('system_settings').select('*');
      if (sData && sData.length > 0) {
        setGlobalSettings(sData[0]);
        applyVisualSettings(sData[0]);
      } else {
        const defaults = { language: 'en', theme: 'dark', font_size: 'normal', primary_color: '#d4af37' };
        setGlobalSettings(defaults);
        applyVisualSettings(defaults);
      }

      setConnectionError('');
      loadGeminiStatus();
      await refreshData();
    } catch (err) {
      console.error(err);
      setConnectionError(err?.message || 'No response');
    } finally {
      setLoading(false);
    }
  };

  const loadGeminiStatus = async () => {
    try {
      if (typeof supabase.rpc !== 'function') return;
      const { data, error } = await supabase.rpc('gemini_key_status');
      // Migration not run yet: leave the import usable and let the server say what is missing.
      if (!error && data) setGeminiStatus({ configured: !!data.configured, masked: data.masked || '' });
    } catch (err) {
      console.error('Could not read Gemini key status:', err);
    }
  };

  const refreshData = async () => {
    try {
      const [p, c, t, u, d, logs, inv, plans] = await Promise.all(
        ['profiles', 'clients', 'tasks', 'daily_updates', 'delivered_work', 'time_logs', 'invoices', 'monthly_plans'].map(fetchAll)
      );
      // A failed request keeps what is already on screen instead of blanking the table.
      const newestFirst = (rows, key) => [...rows].sort((a, b) => String(b[key] || '').localeCompare(String(a[key] || '')));

      if (!p.error) setProfiles((p.data || []).map(normalizeProfileRole));
      if (!c.error) setClients(c.data || []);
      if (!t.error) setTasks(newestFirst(t.data || [], 'last_updated'));
      if (!u.error) setDailyUpdates(newestFirst(u.data || [], 'date'));
      if (!d.error) setDeliveredWork(newestFirst(d.data || [], 'delivery_date'));
      if (!logs.error) {
        setTimeLogs(newestFirst(logs.data || [], 'clock_in'));
        timeLogsLoadedRef.current = true;
      }
      // Billing documents (finance roles only; RLS returns nothing for everyone else)
      if (!inv.error) setInvoices(inv.data || []);
      setInvoicesError(inv.error ? inv.error.message : '');
      if (!plans.error) setMonthlyPlans(plans.data || []);
    } catch (err) {
      console.error('Error fetching tables data:', err);
    }
  };

  const handleAuthSuccess = async (user) => {
    setSessionUser(user);
    setLoading(true);
    await loadUserProfile(user.id, user.email);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    setCurrentUserProfile(null);
    setActiveView('dashboard');
  };

  const handleUpdateProfileRole = async (profileId, newRole) => {
    try {
      const targetProfile = profiles.find(p => p.id === profileId);
      const safeRole = guardDeveloperRole(newRole, targetProfile?.email);

      await check(supabase
        .from('profiles')
        .update({ role: safeRole })
        .eq('id', profileId));

      await refreshData();
      return { success: true };
    } catch (err) {
      return reportFailure('Updating the role', err);
    }
  };

  const handleUpdateProfileDetails = async (profileId, updates) => {
    try {
      // The browser can only change the signed-in user's own login password.
      if (updates.password && !isUsingMock && currentUserProfile?.id !== profileId) {
        return { success: false, error: "Another person's login password cannot be changed from the CRM. Reset it in Supabase > Authentication > Users." };
      }

      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', profileId);

      if (error) throw error;

      if (updates.password && !isUsingMock && currentUserProfile?.id === profileId) {
        const { error: authErr } = await supabase.auth.updateUser({ password: updates.password });
        if (authErr) throw authErr;
      }

      if (currentUserProfile?.id === profileId) {
        await loadUserProfile(profileId, currentUserProfile.email);
      } else {
        await refreshData();
      }
      return { success: true };
    } catch (err) {
      console.error('Error updating profile details:', err);
      return { success: false, error: err.message };
    }
  };

  const handleCreateMemberAccount = async ({ email, fullName, password, role }) => {
    const safeRole = guardDeveloperRole(role, email);
    try {
      if (isUsingMock) {
        const localStorageProfiles = JSON.parse(localStorage.getItem('gloma_profiles') || '[]');
        const emailExists = localStorageProfiles.some(p => p.email.toLowerCase() === email.toLowerCase());
        if (emailExists) {
          throw new Error('User already exists in profiles system.');
        }

        const newUserId = 'mock-user-' + Math.random().toString(36).substr(2, 9);
        const newProfile = {
          id: newUserId,
          email: email.toLowerCase(),
          full_name: fullName,
          role: safeRole,
          password: password,
          language: 'en',
          avatar_url: `https://api.dicebear.com/7.x/initials/svg?seed=${fullName}`
        };
        
        localStorageProfiles.push(newProfile);
        localStorage.setItem('gloma_profiles', JSON.stringify(localStorageProfiles));
        await refreshData();
        return { success: true };
      } else {
        const tempSupabase = createClient(
          import.meta.env.VITE_SUPABASE_URL,
          import.meta.env.VITE_SUPABASE_ANON_KEY,
          {
            auth: {
              persistSession: false,
              autoRefreshToken: false
            }
          }
        );
        
        const { data, error } = await tempSupabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              role: safeRole
            }
          }
        });

        if (error) throw error;
        // Supabase answers "success" with no identities when the email is already registered.
        if (data.user && data.user.identities && data.user.identities.length === 0) {
          throw new Error('An account with this email already exists.');
        }

        if (data.user) {
          const { error: profileErr } = await supabase
            .from('profiles')
            .update({ password: password, language: 'en', role: safeRole })
            .eq('id', data.user.id);

          if (profileErr) {
             await supabase.from('profiles').insert({
               id: data.user.id,
               email: email.toLowerCase(),
               full_name: fullName,
               role: safeRole,
               password: password,
               language: 'en',
               avatar_url: `https://api.dicebear.com/7.x/initials/svg?seed=${fullName}`
             });
          }
        }
        
        await refreshData();
        return { success: true };
      }
    } catch (err) {
      console.error('Error creating member account:', err);
      return { success: false, error: err.message };
    }
  };

  const handleSaveGlobalSettings = async (settingsObj) => {
    try {
      const { data, error } = await supabase.from('system_settings').select('*');
      if (error) throw error;
      if (data && data.length > 0) {
        await check(supabase
          .from('system_settings')
          .update(settingsObj)
          .eq('id', data[0].id));
      } else {
        await check(supabase
          .from('system_settings')
          .insert(settingsObj));
      }
      setGlobalSettings(prev => ({ ...prev, ...settingsObj }));
      applyVisualSettings(settingsObj);
    } catch (err) {
      reportFailure('Saving the settings', err);
    }
  };

  // Developer-only: the key goes into a locked server table through set_gemini_key().
  const handleSaveGeminiKey = async (key) => {
    if (currentUserProfile?.role !== 'Developer') return { success: false, error: 'Only the Developer can change the Gemini key.' };
    try {
      const { error } = await supabase.rpc('set_gemini_key', { new_key: String(key || '').trim() });
      if (error) throw error;
      await loadGeminiStatus();
      return { success: true };
    } catch (err) {
      console.error('Error saving Gemini key:', err);
      const detail = [err?.message, err?.details, err?.hint].filter(Boolean).join(' - ') || 'Unknown error';
      return {
        success: false,
        error: /set_gemini_key|schema cache|could not find the function/i.test(detail)
          ? `The database is not set up for the Gemini key yet. Run supabase_setup_everything.sql in the Supabase SQL Editor, then try again. (${detail})`
          : `Could not save the key: ${detail}`
      };
    }
  };

  const handleSaveClient = async (clientObj) => {
    try {
      const existing = clientObj.id && clients.some(c => c.id === clientObj.id);
      const { error } = existing
        ? await supabase.from('clients').update(clientObj).eq('id', clientObj.id)
        : await supabase.from('clients').insert(clientObj);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error saving client:', err);
      return { success: false, error: err.message };
    }
  };

  const handleDeleteClient = async (clientId) => {
    try {
      const { error } = await supabase.from('clients').delete().eq('id', clientId);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error deleting client:', err);
      return { success: false, error: err.message };
    }
  };

  const handleSaveInvoice = async (docObj) => {
    try {
      const existing = docObj.id && invoices.some(d => d.id === docObj.id);
      const { error } = existing
        ? await supabase.from('invoices').update(docObj).eq('id', docObj.id)
        : await supabase.from('invoices').insert(docObj);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error saving invoice:', err);
      return { success: false, error: err.message };
    }
  };

  const handleDeleteInvoice = async (docId) => {
    try {
      const { error } = await supabase.from('invoices').delete().eq('id', docId);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error deleting invoice:', err);
      return { success: false, error: err.message };
    }
  };

  const handleSavePlan = async (planObj) => {
    try {
      const existing = planObj.id && monthlyPlans.some(p => p.id === planObj.id);
      const { error } = existing
        ? await supabase.from('monthly_plans').update(planObj).eq('id', planObj.id)
        : await supabase.from('monthly_plans').insert(planObj);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error saving monthly plan:', err);
      return { success: false, error: err.message };
    }
  };

  const handleDeletePlan = async (planId) => {
    try {
      const { error } = await supabase.from('monthly_plans').delete().eq('id', planId);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error deleting monthly plan:', err);
      return { success: false, error: err.message };
    }
  };

  const handleSaveTask = async (taskObj) => {
    try {
      const existing = tasks.some(t => t.id === taskObj.id);
      let error;

      if (existing) {
        ({ error } = await supabase
          .from('tasks')
          .update(taskObj)
          .eq('id', taskObj.id));
      } else {
        ({ error } = await supabase
          .from('tasks')
          .insert(taskObj));
      }

      if (error) throw error;

      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error saving task:', err);
      return { success: false, error: contentSaveError(err) };
    }
  };

  // Content-calendar AI import: every item in one request.
  const handleSaveTasks = async (taskList) => {
    try {
      const { error } = await supabase.from('tasks').insert(taskList);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Error importing content items:', err);
      return { success: false, error: contentSaveError(err) };
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await check(supabase.from('tasks').delete().eq('id', taskId));
      await refreshData();
      return { success: true };
    } catch (err) {
      return reportFailure('Deleting the task', err);
    }
  };

  const handleSaveUpdate = async (updateObj) => {
    try {
      let { error: insertError } = await supabase.from('daily_updates').insert(updateObj);
      // Before supabase_add_eod_report_types.sql is run the report columns do not exist:
      // save the update without them (the readable summary is already in work_completed).
      if (insertError && /report_type|report_data/i.test(insertError.message || '')) {
        const { report_type: _type, report_data: _data, ...plainUpdate } = updateObj;
        ({ error: insertError } = await supabase.from('daily_updates').insert(plainUpdate));
      }
      if (insertError) return { success: false, error: insertError.message };

      // Update corresponding task details automatically
      if (updateObj.task_id) {
        const associatedTask = tasks.find(t => t.id === updateObj.task_id);
        if (associatedTask) {
          const updatedPercentage = updateObj.status_at_end === 'Delivered' ? 1.0 : associatedTask.progress;
          await supabase
            .from('tasks')
            .update({
              status: updateObj.status_at_end,
              todays_update: updateObj.work_completed,
              progress: updatedPercentage,
              blockers_notes: updateObj.blockers || associatedTask.blockers_notes
            })
            .eq('id', updateObj.task_id);
        }
      }
      
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error(err);
      return { success: false, error: err.message };
    }
  };

  const handleDeleteUpdate = async (updateId) => {
    try {
      await check(supabase.from('daily_updates').delete().eq('id', updateId));
      await refreshData();
    } catch (err) {
      reportFailure('Deleting the update', err);
    }
  };

  const handleSaveDelivery = async (deliveryObj) => {
    try {
      const existing = deliveryObj.id && deliveredWork.some(d => d.id === deliveryObj.id);
      
      if (existing) {
        await check(supabase
          .from('delivered_work')
          .update(deliveryObj)
          .eq('id', deliveryObj.id));
      } else {
        await check(supabase
          .from('delivered_work')
          .insert(deliveryObj));
          
        if (deliveryObj.task_id) {
          await check(supabase
            .from('tasks')
            .update({
              status: 'Delivered',
              progress: 1.0,
              final_delivery_link: deliveryObj.final_drive_link,
              todays_update: `Delivered: ${deliveryObj.deliverable_name}`,
              last_updated: new Date().toISOString()
            })
            .eq('id', deliveryObj.task_id));
        }
      }
      
      await refreshData();
      return { success: true };
    } catch (err) {
      await refreshData();
      return reportFailure('Saving the delivery', err);
    }
  };

  const handleDeleteDelivery = async (delId) => {
    try {
      await check(supabase.from('delivered_work').delete().eq('id', delId));
      await refreshData();
    } catch (err) {
      reportFailure('Deleting the delivery', err);
    }
  };

  const handleClockIn = async () => {
    if (!currentUserProfile?.id) return;
    const alreadyActive = timeLogs.some(l => l.user_id === currentUserProfile.id && !l.clock_out);
    if (alreadyActive) return;

    try {
      await check(supabase.from('time_logs').insert({
        user_id: currentUserProfile.id,
        employee_name: currentUserProfile.full_name,
        work_date: todayStr(),
        clock_in: new Date().toISOString(),
        clock_out: null
      }));
      await refreshData();
    } catch (err) {
      reportFailure('Starting work', err);
    }
  };

  // atISO lets the PC-off recovery close a session at the moment the PC went off
  // instead of "now".
  const handleClockOut = async (logId, atISO) => {
    const log = timeLogs.find(l => l.id === logId);
    if (!log) return;

    let clockOutISO = typeof atISO === 'string' ? atISO : new Date().toISOString();
    if (new Date(clockOutISO) < new Date(log.clock_in)) clockOutISO = log.clock_in;
    const { regularMinutes, overtimeMinutes } = splitWorkedMinutes(log.clock_in, clockOutISO, log.work_date, !!log.ot_enabled);

    try {
      await check(supabase
        .from('time_logs')
        .update({
          clock_out: clockOutISO,
          regular_minutes: regularMinutes,
          overtime_minutes: overtimeMinutes,
          is_holiday: isHoliday(log.work_date)
        })
        .eq('id', logId));
      await refreshData();
    } catch (err) {
      reportFailure('Stopping work', err);
    }
  };

  // Overtime is opt-in: the employee (or HR) switches it on for a session, and only then
  // does time past closing count. The ot_enabled flag is read when the session is closed.
  const handleToggleOvertime = async (logId, enabled) => {
    try {
      const { error } = await supabase.from('time_logs').update({ ot_enabled: !!enabled }).eq('id', logId);
      if (error) throw error;
      await refreshData();
      return { success: true };
    } catch (err) {
      console.error('Overtime toggle failed:', err);
      return {
        success: false,
        error: /ot_enabled|schema cache|column/i.test(err?.message || '')
          ? 'Overtime is not set up in the database yet. Run supabase_setup_everything.sql in the Supabase SQL Editor.'
          : err?.message
      };
    }
  };

  const handleImportBulkData = async (bulkObj) => {
    try {
      if (bulkObj.tasks && bulkObj.tasks.length > 0) {
        for (const t of bulkObj.tasks) {
          const exists = tasks.some(x => x.id === t.id);
          if (exists) {
            await check(supabase.from('tasks').update(t).eq('id', t.id));
          } else {
            await check(supabase.from('tasks').insert(t));
          }
        }
      }
      await refreshData();
    } catch (err) {
      reportFailure('Importing the data', err);
      await refreshData();
    }
  };

  const navTo = (view) => {
    setActiveView(view);
    setMobileNavOpen(false);
  };

  handleClockOutRef.current = handleClockOut;

  if (loading) {
    return (
      <div style={styles.loaderContainer}>
        <div style={styles.loaderPrism}></div>
        <div style={styles.loaderText}>LOADING GLOMA CRM...</div>
      </div>
    );
  }

  if (connectionError) {
    return (
      <div style={{ ...styles.loaderContainer, padding: '24px', textAlign: 'center' }}>
        <div style={styles.loaderText}>SERVER NOT RESPONDING</div>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', maxWidth: '440px', lineHeight: 1.6 }}>
          The CRM database did not answer. Check your internet connection and try again. If it keeps happening,
          tell the Developer: the Supabase project may need a restart.
        </p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)', maxWidth: '440px' }}>{connectionError}</p>
        <button type="button" className="btn-primary" style={{ marginTop: '8px' }} onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }

  if (!sessionUser) {
    return (
      <>
        <Login onAuthSuccess={handleAuthSuccess} />
        <UpdateBanner />
      </>
    );
  }

  return (
    <div className="app-container">

      {/* Mobile-only top bar with hamburger toggle */}
      <div className="mobile-topbar">
        <button className="mobile-icon-btn" onClick={() => setMobileNavOpen(true)} aria-label="Open menu">
          <Menu size={20} />
        </button>
        <img src="/logo.png" alt="Gloma Logo" style={{ width: '26px', height: '26px', objectFit: 'contain' }} />
        <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 800, letterSpacing: '0.06em', fontSize: 'var(--font-size-md)' }}>
          GLOMA
        </span>
      </div>

      {/* Backdrop shown behind the mobile drawer */}
      <div
        className={`sidebar-overlay ${mobileNavOpen ? 'visible' : ''}`}
        onClick={() => setMobileNavOpen(false)}
      />

      {/* Sidebar Navigation */}
      <div className={`glass-panel sidebar-panel ${mobileNavOpen ? 'open' : ''}`} style={styles.sidebar}>

        {/* Branding header */}
        <div style={styles.sidebarBrand}>
          <img src="/logo.png" alt="Gloma Logo" style={styles.logoImage} />
          <div style={{ flex: 1 }}>
            <div style={styles.brandTitle}>GLOMA</div>
            <div style={styles.brandSubtitle}>CRM PORTAL</div>
          </div>
          <button className="mobile-icon-btn" onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        {/* Navigation Items */}
        <nav style={styles.navMenu}>

          <button
            onClick={() => navTo('dashboard')}
            className={`nav-btn ${activeView === 'dashboard' ? 'active' : ''}`}
          >
            <LayoutDashboard size={18} /> {sbT.dashboard}
          </button>

          <button
            onClick={() => navTo('clients')}
            className={`nav-btn ${activeView === 'clients' ? 'active' : ''}`}
          >
            <Users size={18} /> {sbT.clients}
          </button>

          <button
            onClick={() => navTo('tasks')}
            className={`nav-btn ${activeView === 'tasks' ? 'active' : ''}`}
          >
            <Layers size={18} /> {sbT.tasks}
          </button>

          <button
            onClick={() => navTo('calendar')}
            className={`nav-btn ${activeView === 'calendar' ? 'active' : ''}`}
          >
            <Calendar size={18} /> {sbT.calendar}
          </button>

          <button
            onClick={() => navTo('updates')}
            className={`nav-btn ${activeView === 'updates' ? 'active' : ''}`}
          >
            <Send size={18} /> {sbT.updates}
          </button>

          <button
            onClick={() => navTo('deliveries')}
            className={`nav-btn ${activeView === 'deliveries' ? 'active' : ''}`}
          >
            <FileCheck size={18} /> {sbT.deliveries}
          </button>

          <button
            onClick={() => navTo('payslips')}
            className={`nav-btn ${activeView === 'payslips' ? 'active' : ''}`}
          >
            <Receipt size={18} /> {sbT.payslips}
          </button>

          <button
            onClick={() => navTo('workHours')}
            className={`nav-btn ${activeView === 'workHours' ? 'active' : ''}`}
          >
            <Clock size={18} /> {sbT.workHours}
          </button>

          {/* Attendance: every employee marks their own; HR/admin can add for others */}
          <button
            onClick={() => navTo('attendance')}
            className={`nav-btn ${activeView === 'attendance' ? 'active' : ''}`}
          >
            <CalendarCheck size={18} /> {sbT.attendance}
          </button>

          {/* Company Finance: Admin/Manager/Coordinator & Accountant/Developer only */}
          {['Developer', 'Admin', 'Manager', 'Coordinator & Accountant'].includes(currentUserProfile?.role) && (
            <button
              onClick={() => navTo('finance')}
              className={`nav-btn ${activeView === 'finance' ? 'active' : ''}`}
            >
              <Wallet size={18} /> {sbT.finance}
            </button>
          )}

          {/* Invoices & Quotations: same finance roles as Company Finance */}
          {['Developer', 'Admin', 'Manager', 'Coordinator & Accountant'].includes(currentUserProfile?.role) && (
            <button
              onClick={() => navTo('invoices')}
              className={`nav-btn ${activeView === 'invoices' ? 'active' : ''}`}
            >
              <FileText size={18} /> {sbT.invoices}
            </button>
          )}

          {/* Letters & letterheads: same finance roles */}
          {['Developer', 'Admin', 'Manager', 'Coordinator & Accountant'].includes(currentUserProfile?.role) && (
            <button
              onClick={() => navTo('letters')}
              className={`nav-btn ${activeView === 'letters' ? 'active' : ''}`}
            >
              <Mail size={18} /> {sbT.letters || 'Letters'}
            </button>
          )}

          {/* Team directory: visible to ALL team members */}
          <button
            onClick={() => navTo('team')}
            className={`nav-btn ${activeView === 'team' ? 'active' : ''}`}
          >
            <Users size={18} /> {sbT.team}
          </button>

          {/* Manage Roles: Admin + Developer only */}
          {(currentUserProfile?.role === 'Admin' || currentUserProfile?.role === 'Developer') && (
            <button
              onClick={() => navTo('roles')}
              className={`nav-btn ${activeView === 'roles' ? 'active' : ''}`}
            >
              <Shield size={18} /> {sbT.roles}
            </button>
          )}

          <button
            onClick={() => navTo('settings')}
            className={`nav-btn ${activeView === 'settings' ? 'active' : ''}`}
          >
            <Settings size={18} /> {sbT.settings}
          </button>
        </nav>

        {/* User profile footer */}
        <div style={styles.sidebarFooter}>
          <DesktopUpdate />
          <div style={styles.profileBadge}>
            <div style={styles.avatarMiniOuter}>
              <img 
                src={currentUserProfile?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${currentUserProfile?.full_name}`} 
                alt="" 
                style={styles.avatarMini} 
              />
            </div>
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={styles.profileName}>{currentUserProfile?.full_name}</div>
              <div style={styles.profileRole}>{currentUserProfile?.role}</div>
            </div>
          </div>
          <button onClick={handleSignOut} style={styles.logoutBtn}>
            <LogOut size={14} /> {sbT.signOut}
          </button>
        </div>

      </div>

      {/* Main Area */}
      <div className="main-content">
        
        {/* Connection Notice Banner */}
        {isUsingMock && (
          <div className="glass-panel" style={styles.sandboxBanner}>
            <Cpu size={16} color="var(--color-gold)" />
            <span style={{ fontSize: 'var(--font-size-xs)', flex: 1 }}>
              {sbT.offlineSandbox}
            </span>
          </div>
        )}

        <UpdateBanner />

        <ClockReminder
          currentUserProfile={currentUserProfile}
          timeLogs={timeLogs}
          onClockOut={handleClockOut}
        />

        {/* Routed views */}
        {activeView === 'dashboard' && (
          <Dashboard
            tasks={tasks}
            profiles={profiles}
            currentUserProfile={currentUserProfile}
            timeLogs={timeLogs}
            onClockIn={handleClockIn}
            onClockOut={handleClockOut}
            onToggleOvertime={handleToggleOvertime}
            lang={lang}
          />
        )}

        {activeView === 'clients' && (
          <Clients
            clients={clients}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            lang={lang}
            currentUserProfile={currentUserProfile}
          />
        )}

        {activeView === 'tasks' && (
          <TaskTracker 
            tasks={tasks} 
            profiles={profiles} 
            clients={clients}
            currentUserProfile={currentUserProfile}
            onSaveTask={handleSaveTask}
            onDeleteTask={handleDeleteTask}
            lang={lang}
          />
        )}

        {activeView === 'calendar' && (
          <ContentCalendar
            tasks={tasks}
            clients={clients}
            profiles={profiles}
            currentUserProfile={currentUserProfile}
            lang={lang}
            monthlyPlans={monthlyPlans}
            geminiStatus={geminiStatus}
            onSaveGeminiKey={handleSaveGeminiKey}
            onSaveTask={handleSaveTask}
            onSaveTasks={handleSaveTasks}
            onDeleteTask={handleDeleteTask}
            onSavePlan={handleSavePlan}
            onDeletePlan={handleDeletePlan}
          />
        )}

        {activeView === 'updates' && (
          <DailyUpdates 
            updates={dailyUpdates} 
            tasks={tasks} 
            clients={clients}
            profiles={profiles} 
            currentUserProfile={currentUserProfile}
            onSaveUpdate={handleSaveUpdate}
            onDeleteUpdate={handleDeleteUpdate}
            lang={lang}
          />
        )}

        {activeView === 'deliveries' && (
          <DeliveredWork 
            deliveries={deliveredWork} 
            tasks={tasks} 
            profiles={profiles} 
            currentUserProfile={currentUserProfile}
            onSaveDelivery={handleSaveDelivery}
            onDeleteDelivery={handleDeleteDelivery}
            lang={lang}
          />
        )}

        {activeView === 'workHours' && (
          <WorkHours
            timeLogs={timeLogs}
            profiles={profiles}
            currentUserProfile={currentUserProfile}
            onRefreshData={refreshData}
            lang={lang}
          />
        )}

        {activeView === 'attendance' && (
          <AttendanceMark
            timeLogs={timeLogs}
            currentUserProfile={currentUserProfile}
            onRefreshData={refreshData}
          />
        )}

        {activeView === 'finance' && (
          <Finance
            tasks={tasks}
            clients={clients}
            profiles={profiles}
            timeLogs={timeLogs}
            currentUserProfile={currentUserProfile}
            onSaveTask={handleSaveTask}
            onRefreshData={refreshData}
            onCreateMemberAccount={handleCreateMemberAccount}
            lang={lang}
          />
        )}

        {activeView === 'payslips' && (
          <MyPayslips currentUserProfile={currentUserProfile} />
        )}

        {activeView === 'invoices' && (
          <Invoices
            invoices={invoices}
            clients={clients}
            currentUserProfile={currentUserProfile}
            loadError={invoicesError}
            onSaveInvoice={handleSaveInvoice}
            onDeleteInvoice={handleDeleteInvoice}
          />
        )}

        {activeView === 'letters' && (
          <Letters currentUserProfile={currentUserProfile} />
        )}

        {activeView === 'team' && (
          <TeamMembers
            profiles={profiles}
            currentUserProfile={currentUserProfile}
            lang={lang}
          />
        )}

        {activeView === 'roles' && (
          <ManageRoles
            profiles={profiles}
            currentUserProfile={currentUserProfile}
            onUpdateProfileRole={handleUpdateProfileRole}
            onUpdateProfileDetails={handleUpdateProfileDetails}
            onCreateMemberAccount={handleCreateMemberAccount}
            onRefreshProfiles={refreshData}
            lang={lang}
          />
        )}

        {activeView === 'settings' && (
          <SetupSettings
            profiles={profiles} 
            currentUserProfile={currentUserProfile}
            globalSettings={globalSettings}
            onUpdateProfileRole={handleUpdateProfileRole}
            onSaveGlobalSettings={handleSaveGlobalSettings}
            onImportBulkData={handleImportBulkData}
            onUpdateProfileDetails={handleUpdateProfileDetails}
            onCreateMemberAccount={handleCreateMemberAccount}
            lang={lang}
          />
        )}

      </div>
    </div>
  );
}

const styles = {
  loaderContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    width: '100vw',
    backgroundColor: '#0A0F1D',
    gap: '24px'
  },
  loaderPrism: {
    width: '50px',
    height: '50px',
    backgroundColor: 'var(--color-gold)',
    clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)',
    animation: 'spin 1.5s linear infinite'
  },
  loaderText: {
    fontFamily: 'var(--font-heading)',
    fontSize: 'var(--font-size-sm)',
    fontWeight: 'bold',
    color: '#D4AF37',
    letterSpacing: '0.25em'
  },
  sidebar: {
    border: 'none',
    borderRight: '1px solid var(--border-glass)',
    backgroundColor: 'var(--bg-secondary)',
    borderRadius: 0,
    height: '100vh',
    padding: '24px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '24px',
    transition: 'background-color 0.3s ease'
  },
  sidebarBrand: {
    display: 'flex',
    alignItems: 'center',
    padding: '0 8px',
    gap: '12px'
  },
  logoImage: {
    width: '38px',
    height: '38px',
    objectFit: 'contain'
  },
  brandTitle: {
    fontFamily: 'var(--font-heading)',
    fontSize: 'var(--font-size-xl)',
    fontWeight: '800',
    letterSpacing: '0.08em',
    color: 'var(--color-text-primary)',
    lineHeight: 1
  },
  brandSubtitle: {
    fontSize: 'var(--font-size-xs)',
    fontWeight: 'bold',
    color: 'var(--color-gold)',
    letterSpacing: '0.2em',
    marginTop: '4px'
  },
  navMenu: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    flex: 1
  },
  navBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    width: '100%',
    padding: '11px 16px',
    border: 'none',
    borderRadius: 'var(--radius-sm)',
    fontSize: 'var(--font-size-sm)',
    fontWeight: '600',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all var(--transition-fast)'
  },
  sidebarFooter: {
    borderTop: '1px solid var(--border-subtle)',
    paddingTop: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  },
  profileBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '4px'
  },
  avatarMiniOuter: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border: '1px solid var(--color-gold)',
    overflow: 'hidden'
  },
  avatarMini: {
    width: '100%',
    height: '100%',
    objectFit: 'cover'
  },
  profileName: {
    fontSize: 'var(--font-size-sm)',
    fontWeight: '600',
    color: 'var(--color-text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  profileRole: {
    fontSize: 'var(--font-size-xs)',
    color: 'var(--color-text-secondary)',
    textTransform: 'uppercase'
  },
  logoutBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    padding: '8px',
    backgroundColor: 'var(--bg-translucent-white)',
    border: '1px solid var(--border-subtle)',
    color: 'var(--color-text-secondary)',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    fontSize: 'var(--font-size-sm)',
    fontWeight: '600',
    transition: 'all var(--transition-fast)'
  },
  sandboxBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 18px',
    backgroundColor: 'rgba(212, 175, 55, 0.04)',
    border: '1px solid rgba(212, 175, 55, 0.15)',
    borderRadius: 'var(--radius-sm)',
    marginBottom: '20px',
    color: 'var(--color-text-primary)'
  }
};
