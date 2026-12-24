import React, { useState, useRef, useEffect } from 'react';
import { UserSession, Language, NotificationItem, MovementTicket, StoreItem } from '../types';
import { translations } from '../i18n/translations';
import {
  isNotificationForUser,
  formatShortNotification,
  NotificationKindIcon,
} from './NotificationsView';
import { Package, Globe, LogOut, Shield, Bell, Settings, X, CheckCheck, Building2, MapPin } from 'lucide-react';

export type PortalTab =
  | 'dashboard'
  | 'new_ticket'
  | 'track_ticket'
  | 'admin_tickets'
  | 'manage_users'
  | 'reports'
  | 'locations'
  | 'sheets'
  | 'notifications';

interface PortalHeaderProps {
  session: UserSession;
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  onOpenSettings: () => void;
  notifications: NotificationItem[];
  tickets?: MovementTicket[];
  stores?: StoreItem[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDismissNotification: (id: string) => void;
  onNavigateToTicket: (ticketNumber?: string) => void;
  lang: Language;
  onToggleLang: () => void;
  onLogout: () => void;
}

export const PortalHeader: React.FC<PortalHeaderProps> = ({
  session,
  activeTab,
  onSelectTab,
  onOpenSettings,
  notifications,
  tickets,
  stores,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDismissNotification,
  onNavigateToTicket,
  lang,
  onToggleLang,
  onLogout,
}) => {
  const t = translations[lang];
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const notifContainerRef = useRef<HTMLDivElement>(null);

  const visibleNotifs = notifications.filter((n) =>
    isNotificationForUser(n, session, tickets, stores)
  );
  const unreadCount = visibleNotifs.filter((n) => !n.read).length;
  const displayedNotifs =
    notifFilter === 'unread' ? visibleNotifs.filter((n) => !n.read) : visibleNotifs;
  const isAdmin = session.role === 'admin';

  const departmentName = (() => {
    const details = session.sheetDetails;
    if (!details) return '';
    const entry = Object.entries(details).find(([k, v]) =>
      /department|dept/i.test(k) && typeof v === 'string' && v.trim().length > 0
    );
    return entry ? entry[1].trim() : '';
  })();

  const businessTitle = (() => {
    const details = session.sheetDetails;
    if (!details) return '';
    const entry = Object.entries(details).find(([k, v]) =>
      /business\s*title/i.test(k) && typeof v === 'string' && v.trim().length > 0
    );
    const val = entry ? entry[1].trim() : '';
    if (!val) return '';
    if (session.designation && val.toLowerCase() === session.designation.trim().toLowerCase()) {
      return '';
    }
    return val;
  })();

  // Close Facebook-style notification overlay on outside click or Escape key
  useEffect(() => {
    if (!notifOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifOpen]);

  // Base tabs: drivers see Dashboard & Track Ticket; stores/admins also see New Ticket
  const baseTabs: { id: PortalTab; label: string }[] =
    session.role === 'driver'
      ? [
          { id: 'dashboard', label: t.dashboard },
          { id: 'track_ticket', label: t.trackTicket },
        ]
      : [
          { id: 'dashboard', label: t.dashboard },
          { id: 'new_ticket', label: t.newTicket },
          { id: 'track_ticket', label: t.trackTicket },
        ];

  // Admin-only tabs
  const adminTabs: { id: PortalTab; label: string }[] = [
    { id: 'admin_tickets', label: t.adminTickets },
    { id: 'manage_users', label: t.manageUsers },
    { id: 'reports', label: t.reports },
    { id: 'locations', label: t.locations },
    { id: 'sheets', label: t.sheetsSync },
  ];

  const tabs = isAdmin ? [...baseTabs, ...adminTabs] : baseTabs;

  return (
    <header className="w-full bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm print:hidden">
      {/* Top Navy Banner */}
      <div className="bg-[#0c2340] text-white px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-600 rounded-lg text-white">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight leading-none">{t.portalTitle}</h1>
              <p className="text-xs text-slate-300 mt-0.5">{t.portalSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onToggleLang}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-slate-700 transition-all"
            >
              <Globe className="w-3.5 h-3.5 text-blue-400" />
              {t.languageSwitch}
            </button>
          </div>
        </div>
      </div>

      {/* User Info & Navigation Tabs Bar */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-3">
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 shadow-inner flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-2 text-sm flex-wrap">
              <span className="font-bold text-slate-900">{session.fullName}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-600 font-mono text-xs">{session.employeeId}</span>
            </div>
            {session.designation && (
              <p className="text-xs text-slate-700 font-medium leading-tight">
                {session.designation}
                {businessTitle ? ` · ${businessTitle}` : ''}
              </p>
            )}
            {(departmentName || session.location || session.store) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 leading-tight">
                {departmentName && (
                  <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                    <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{departmentName}</span>
                  </span>
                )}
                {(session.store || session.location) && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>
                      {session.store && session.location && session.store !== session.location
                        ? `${session.store} · ${session.location}`
                        : session.store || session.location}
                    </span>
                  </span>
                )}
              </div>
            )}
            <div className="pt-0.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-slate-200 text-slate-800 rounded-full text-[11px] font-semibold uppercase tracking-wider">
                <Shield className="w-3 h-3 text-blue-600" />
                {session.userTypeLabel || session.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Notification Bell Icon + Facebook-style Popover Overlay */}
            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className={`relative p-2 border rounded-xl transition-all shadow-sm flex items-center gap-1.5 ${
                  notifOpen
                    ? 'bg-blue-50 border-blue-400 text-blue-700'
                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                }`}
                title="Notifications"
                aria-label="Notifications"
                aria-expanded={notifOpen}
              >
                <Bell className="w-4 h-4 text-blue-600" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-rose-600 text-white rounded-full text-[10px] font-bold flex items-center justify-center shadow-md">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="fixed inset-x-3 top-[132px] sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 ltr:sm:right-0 rtl:sm:left-0 sm:w-[360px] bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden flex flex-col max-h-[440px]">
                  {/* Overlay Header */}
                  <div className="px-3.5 py-2.5 border-b border-slate-100 space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          {t.notifications}
                        </h3>
                        {unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded-full text-[10px] font-bold">
                            {unreadCount}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={onMarkAllNotificationsRead}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Mark all</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                          aria-label="Close notifications"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* All / Unread Quick Filter Pills */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNotifFilter('all')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          notifFilter === 'all'
                            ? 'bg-blue-100 text-blue-700'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        All ({visibleNotifs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotifFilter('unread')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                          notifFilter === 'unread'
                            ? 'bg-blue-100 text-blue-700'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Unread ({unreadCount})
                      </button>
                    </div>
                  </div>

                  {/* Compact Scrollable Notification List */}
                  <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
                    {displayedNotifs.length === 0 ? (
                      <div className="py-8 px-4 text-center space-y-1.5">
                        <Bell className="w-6 h-6 text-slate-300 mx-auto" />
                        <p className="text-xs font-medium text-slate-500">
                          {notifFilter === 'unread'
                            ? 'No unread notifications.'
                            : 'No notifications yet.'}
                        </p>
                      </div>
                    ) : (
                      displayedNotifs.map((notif) => {
                        const short = formatShortNotification(notif);
                        return (
                          <div
                            key={notif.id}
                            onClick={() => {
                              onMarkNotificationRead(notif.id);
                              setNotifOpen(false);
                              const tkNo =
                                notif.ticketNumber ||
                                notif.title?.match(/MVT-\d+/i)?.[0] ||
                                notif.message?.match(/MVT-\d+/i)?.[0];
                              onNavigateToTicket(tkNo);
                            }}
                            className={`px-3 py-2 flex items-start gap-2.5 cursor-pointer transition-colors ${
                              notif.read
                                ? 'bg-white hover:bg-slate-50'
                                : 'bg-blue-50/60 hover:bg-blue-50'
                            }`}
                          >
                            <NotificationKindIcon kind={short.kind} read={notif.read} />

                            <div className="flex-1 min-w-0">
                              <p
                                className={`text-[13px] leading-snug break-words ${
                                  notif.read
                                    ? 'font-bold text-slate-800'
                                    : 'font-extrabold text-slate-900'
                                }`}
                              >
                                {short.mainTitle}
                              </p>
                              <p
                                className={`text-[11px] line-clamp-1 leading-snug mt-0.5 ${
                                  short.kind === 'closed'
                                    ? 'text-emerald-700 font-medium'
                                    : 'text-slate-600 font-medium'
                                }`}
                              >
                                {short.action}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1">
                                {short.ticketNumber && (
                                  <span className="font-mono font-semibold text-slate-500">
                                    {short.ticketNumber}
                                  </span>
                                )}
                                {short.ticketNumber && <span>·</span>}
                                <span>{notif.createdAt}</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 pt-1">
                              {!notif.read && (
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDismissNotification(notif.id);
                                }}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors"
                                title="Dismiss"
                                aria-label="Dismiss notification"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Overlay Footer */}
                  {visibleNotifs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        onSelectTab('notifications');
                      }}
                      className="w-full py-2 text-center text-[11px] font-bold text-blue-700 hover:bg-slate-50 border-t border-slate-100 shrink-0 transition-colors"
                    >
                      View all notifications
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Settings Button */}
            <button
              onClick={onOpenSettings}
              className="p-2 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl transition-all shadow-sm flex items-center gap-1.5"
              title="User Settings & Password"
            >
              <Settings className="w-4 h-4 text-slate-700" />
            </button>

            {/* Logout Button */}
            <button
              onClick={onLogout}
              className="px-3.5 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-xl text-xs font-medium transition-all shadow-sm flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.logout}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto py-3 scrollbar-thin">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all shadow-sm ${
                  isActive
                    ? 'bg-[#1e40af] text-white shadow-blue-600/20'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
};
