import { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  Users,
  BellRing,
  IndianRupee,
  Settings,
  LogOut,
  Dumbbell,
  Sun,
  Moon,
} from 'lucide-react';
import { apiFetch, getToken, clearAuth, getStoredUser } from './api';
import LoginScreen from './components/LoginScreen';
import AdminDashboard from './components/AdminDashboard';
import Dashboard from './components/Dashboard';
import MembersPage from './components/MembersPage';
import RemindersPage from './components/RemindersPage';
import PaymentsReportPage from './components/PaymentsReportPage';
import SettingsPage from './components/SettingsPage';
import {
  MemberFormModal,
  PaymentModal,
  RenewModal,
  MemberDetailModal,
} from './components/MemberModals';

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [page, setPage] = useState('dashboard');
  const [theme, setTheme] = useState(() => localStorage.getItem('gymdesk_theme') || 'light');

  // Super Admin state
  const [adminOwners, setAdminOwners] = useState([]);

  // Owner state
  const [dashboard, setDashboard] = useState(null);
  const [members, setMembers] = useState([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [remindersData, setRemindersData] = useState(null);
  const [payments, setPayments] = useState([]);
  const [settings, setSettings] = useState(null);
  const [backups, setBackups] = useState([]);

  // Modals
  const [editingMember, setEditingMember] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [paymentMember, setPaymentMember] = useState(null);
  const [renewMember, setRenewMember] = useState(null);
  const [detailMember, setDetailMember] = useState(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('gymdesk_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onUnauth = () => setUser(null);
    window.addEventListener('gymdesk-unauthorized', onUnauth);
    return () => window.removeEventListener('gymdesk-unauthorized', onUnauth);
  }, []);

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      if (user.role === 'SUPER_ADMIN') {
        const [ownersRes, bakRes] = await Promise.all([
          apiFetch('/api/admin/owners'),
          apiFetch('/api/backups'),
        ]);
        setAdminOwners(ownersRes);
        setBackups(bakRes);
        return;
      }

      const [dashRes, membersRes, remRes, payRes, setRes, bakRes] = await Promise.all([
        apiFetch('/api/dashboard'),
        apiFetch(`/api/members?search=${encodeURIComponent(search)}&filter=${encodeURIComponent(filter)}`),
        apiFetch('/api/reminders/today'),
        apiFetch('/api/payments'),
        apiFetch('/api/settings'),
        apiFetch('/api/backups'),
      ]);
      setDashboard(dashRes);
      setMembers(membersRes);
      setRemindersData(remRes);
      setPayments(payRes);
      setSettings(setRes);
      setBackups(bakRes);
    } catch (err) {
      console.error('Failed loading data:', err);
    }
  }, [user, search, filter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleOpenMemberDetail(memberId) {
    const data = await apiFetch(`/api/members/${memberId}`);
    setDetailMember(data);
  }

  async function handleSaveNewMember(payload) {
    await apiFetch('/api/members', { method: 'POST', body: JSON.stringify(payload) });
    setShowAddModal(false);
    await loadAll();
  }

  async function handleSaveEditMember(payload) {
    await apiFetch(`/api/members/${editingMember.id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setEditingMember(null);
    await loadAll();
  }

  async function handleDeleteMember(member) {
    if (!window.confirm(`Delete ${member.full_name} and all their payment history?`)) return;
    await apiFetch(`/api/members/${member.id}`, { method: 'DELETE' });
    await loadAll();
  }

  async function handleAddPayment(memberId, payload) {
    await apiFetch(`/api/members/${memberId}/payments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setPaymentMember(null);
    if (detailMember?.id === memberId) {
      await handleOpenMemberDetail(memberId);
    }
    await loadAll();
  }

  async function handleRenewMember(memberId, payload) {
    await apiFetch(`/api/members/${memberId}/renew`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setRenewMember(null);
    if (detailMember?.id === memberId) {
      await handleOpenMemberDetail(memberId);
    }
    await loadAll();
  }

  async function handleSaveSettings(payload) {
    const updated = await apiFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setSettings(updated);
    await loadAll();
  }

  async function handleCreateBackup() {
    await apiFetch('/api/backups', { method: 'POST' });
    const list = await apiFetch('/api/backups');
    setBackups(list);
  }

  function handleLogout() {
    clearAuth();
    setUser(null);
  }

  if (!user) {
    return <LoginScreen onLogin={(u) => setUser(u)} />;
  }

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const pendingReminderCount =
    remindersData?.reminders?.filter((r) => !r.sent).length || 0;

  const navItems = isSuperAdmin
    ? []
    : [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'members', label: 'Members', icon: Users },
        { id: 'reminders', label: 'Reminders', icon: BellRing, badge: pendingReminderCount },
        { id: 'payments', label: 'Payments', icon: IndianRupee },
        { id: 'settings', label: 'Settings', icon: Settings },
      ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight block leading-none">
                {isSuperAdmin ? 'GymDesk Admin' : settings?.gym_name || user.gym_name || 'GymDesk'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {user.full_name} ({isSuperAdmin ? 'Super Admin' : 'Owner'})
              </span>
            </div>
          </div>

          {!isSuperAdmin && (
            <nav className="hidden md:flex items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPage(item.id)}
                    className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-emerald-600'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                    {item.badge > 0 && (
                      <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-amber-500 text-white">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title="Toggle Dark/Light Mode"
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {isSuperAdmin ? (
          <AdminDashboard
            owners={adminOwners}
            backups={backups}
            onRefresh={loadAll}
            onCreateBackup={handleCreateBackup}
          />
        ) : (
          <>
            {page === 'dashboard' && (
              <Dashboard
                data={dashboard}
                onNavigateMembers={(nextFilter) => {
                  setFilter(nextFilter);
                  setPage('members');
                }}
                onOpenMember={handleOpenMemberDetail}
              />
            )}

            {page === 'members' && (
              <MembersPage
                members={members}
                search={search}
                onSearchChange={setSearch}
                filter={filter}
                onFilterChange={setFilter}
                onAddMember={() => setShowAddModal(true)}
                onEditMember={(m) => setEditingMember(m)}
                onDeleteMember={handleDeleteMember}
                onAddPayment={(m) => setPaymentMember(m)}
                onRenewMember={(m) => setRenewMember(m)}
                onViewMember={handleOpenMemberDetail}
              />
            )}

            {page === 'reminders' && (
              <RemindersPage data={remindersData} onRefresh={loadAll} />
            )}

            {page === 'payments' && <PaymentsReportPage payments={payments} />}

            {page === 'settings' && (
              <SettingsPage
                settings={settings}
                backups={backups}
                onSaveSettings={handleSaveSettings}
                onCreateBackup={handleCreateBackup}
                theme={theme}
                onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Nav for Owners */}
      {!isSuperAdmin && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`relative flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold ${
                  active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                {item.label}
                {item.badge > 0 && (
                  <span className="absolute top-1.5 right-3 px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-amber-500 text-white">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Modals */}
      {showAddModal && (
        <MemberFormModal
          plans={settings?.plans || []}
          onSave={handleSaveNewMember}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {editingMember && (
        <MemberFormModal
          member={editingMember}
          plans={settings?.plans || []}
          onSave={handleSaveEditMember}
          onClose={() => setEditingMember(null)}
        />
      )}

      {paymentMember && (
        <PaymentModal
          member={paymentMember}
          onSave={handleAddPayment}
          onClose={() => setPaymentMember(null)}
        />
      )}

      {renewMember && (
        <RenewModal
          member={renewMember}
          plans={settings?.plans || []}
          onSave={handleRenewMember}
          onClose={() => setRenewMember(null)}
        />
      )}

      {detailMember && (
        <MemberDetailModal
          member={detailMember}
          onClose={() => setDetailMember(null)}
          onAddPayment={(m) => {
            setDetailMember(null);
            setPaymentMember(m);
          }}
          onRenew={(m) => {
            setDetailMember(null);
            setRenewMember(m);
          }}
        />
      )}
    </div>
  );
}
