import React, { useState, useMemo, useEffect } from 'react';
import { PortalUser, Language, UserRole, StoreItem } from '../types';
import { translations } from '../i18n/translations';
import { inferUserRoleFromLabel, isStoreStatusActive } from '../services/googleDriveService';
import { UserPlus, Search, Trash2, Truck, Pencil, X, Check, Phone, Mail, ShieldCheck, ShieldOff, KeyRound } from 'lucide-react';

const FALLBACK_USER_TYPES = ['Operator', 'Driver', 'Store Manager', 'Manager', 'Admin'];

interface ManageUsersViewProps {
  users: PortalUser[];
  userTypes: string[];
  stores?: StoreItem[];
  locations?: string[];
  onAddUser: (user: PortalUser) => void;
  onUpdateUser: (user: PortalUser) => void;
  onDeleteUser: (employeeId: string) => void;
  onResetUserPassword?: (employeeId: string) => Promise<void>;
  lang: Language;
}

const ROLE_DISPLAY_NAMES: Record<UserRole, string> = {
  admin: 'Admin',
  manager: 'Manager',
  store_manager: 'Store Manager',
  driver: 'Driver',
  operator: 'Operator',
};

export const ManageUsersView: React.FC<ManageUsersViewProps> = ({
  users,
  userTypes,
  stores = [],
  locations = [],
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onResetUserPassword,
  lang,
}) => {
  const t = translations[lang];

  const storeOptions = useMemo(() => {
    const map = new Map<string, string>();
    stores
      .filter((s) => isStoreStatusActive(s.status))
      .forEach((s) => {
        const clean = s.name.trim();
        if (clean && !map.has(clean.toLowerCase())) {
          map.set(clean.toLowerCase(), clean);
        }
      });
    locations.forEach((loc) => {
      const clean = loc.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [stores, locations]);

  const userTypeOptions = useMemo(() => {
    const map = new Map<string, string>();
    userTypes.forEach((label) => {
      const clean = label.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    users.forEach((u) => {
      const clean = u.userTypeLabel?.trim();
      if (clean && !map.has(clean.toLowerCase())) {
        map.set(clean.toLowerCase(), clean);
      }
    });
    if (map.size > 0) return Array.from(map.values());
    return FALLBACK_USER_TYPES;
  }, [userTypes, users]);

  const [viewFilter, setViewFilter] = useState<'all' | 'drivers'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add user / driver form state
  const [employeeId, setEmployeeId] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [designation, setDesignation] = useState('');
  const [userTypeLabel, setUserTypeLabel] = useState<string>(() => userTypeOptions[0] || 'Operator');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [assignedStore, setAssignedStore] = useState<string>('');

  const userType: UserRole = inferUserRoleFromLabel(userTypeLabel);

  useEffect(() => {
    if (userTypeOptions.length > 0 && !userTypeOptions.includes(userTypeLabel)) {
      setUserTypeLabel(userTypeOptions[0]);
    }
  }, [userTypeOptions, userTypeLabel]);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<PortalUser | null>(null);
  const [editError, setEditError] = useState('');
  const [pwdResetStatus, setPwdResetStatus] = useState('');
  const [isResettingPwd, setIsResettingPwd] = useState(false);

  const driverCount = users.filter((u) => u.userType === 'driver').length;
  const activeDriverCount = users.filter((u) => u.userType === 'driver' && u.isActive).length;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId.trim() || !fullName.trim()) return;
    const storeVal = assignedStore.trim();
    onAddUser({
      employeeId: employeeId.trim(),
      username: username.trim() || employeeId.trim(),
      fullName: fullName.trim(),
      email: email.trim() || 'user@transport.com',
      mobile: mobile.trim() || '+968',
      designation:
        designation.trim() || (userType === 'driver' ? 'Driver' : 'Logistics Operator'),
      userType,
      userTypeLabel: userTypeLabel.trim(),
      location: userType === 'driver' || !storeVal ? undefined : storeVal,
      store: userType === 'driver' || !storeVal ? undefined : storeVal,
      ...(vehicleNumber.trim() ? { vehicleNumber: vehicleNumber.trim() } : {}),
      ...(vehicleType.trim() ? { vehicleType: vehicleType.trim() } : {}),
      ...(licenseNumber.trim() ? { licenseNumber: licenseNumber.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      isActive: true,
    });
    setEmployeeId('');
    setUsername('');
    setFullName('');
    setEmail('');
    setMobile('');
    setDesignation('');
    setVehicleNumber('');
    setVehicleType('');
    setLicenseNumber('');
    setNotes('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editingUser.fullName.trim()) {
      setEditError('Full name is required.');
      return;
    }
    setEditError('');
    const cleanLocation = editingUser.location?.trim() || undefined;
    const cleanStore = editingUser.store?.trim() || cleanLocation;
    onUpdateUser({
      ...editingUser,
      fullName: editingUser.fullName.trim(),
      username: editingUser.username.trim() || editingUser.employeeId,
      email: editingUser.email.trim(),
      mobile: editingUser.mobile.trim(),
      designation: editingUser.designation.trim() || (editingUser.userType === 'driver' ? 'Driver' : 'Staff'),
      userTypeLabel:
        editingUser.userTypeLabel?.trim() || ROLE_DISPLAY_NAMES[editingUser.userType],
      location: editingUser.userType === 'driver' ? undefined : cleanLocation,
      store: editingUser.userType === 'driver' ? undefined : cleanStore,
      vehicleNumber: editingUser.vehicleNumber?.trim() || undefined,
      vehicleType: editingUser.vehicleType?.trim() || undefined,
      licenseNumber: editingUser.licenseNumber?.trim() || undefined,
      notes: editingUser.notes?.trim() || undefined,
    });
    setEditingUser(null);
  };

  const filteredUsers = users.filter((u) => {
    if (viewFilter === 'drivers' && u.userType !== 'driver') return false;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.employeeId.toLowerCase().includes(q) ||
      (u.mobile && u.mobile.toLowerCase().includes(q)) ||
      (u.vehicleNumber && u.vehicleNumber.toLowerCase().includes(q))
    );
  });

  const handleSwitchFilter = (next: 'all' | 'drivers') => {
    setViewFilter(next);
    if (next === 'drivers') {
      const driverOption = userTypeOptions.find((opt) =>
        opt.toLowerCase().includes('driver')
      );
      setUserTypeLabel(driverOption || 'Driver');
    }
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{t.userManagement}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {users.length} {t.accountsCount} · {users.filter((u) => u.isActive).length} {t.activeCount} ·{' '}
              <strong>{activeDriverCount}/{driverCount} Drivers Active</strong>
            </p>
          </div>

          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => handleSwitchFilter('all')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                viewFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Users ({users.length})
            </button>
            <button
              type="button"
              onClick={() => handleSwitchFilter('drivers')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                viewFilter === 'drivers'
                  ? 'bg-[#1e40af] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              Drivers ({driverCount})
            </button>
          </div>
        </div>

        {/* Add User / Driver Form */}
        <form onSubmit={handleAdd} className="space-y-4 pt-4 border-t border-slate-200">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            {viewFilter === 'drivers' ? 'Add New Driver' : 'Add User / Driver'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {t.employeeId} *
              </label>
              <input
                type="text"
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                placeholder="e.g. 118486"
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Username *
              </label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Login username"
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {t.fullName} *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {t.userType}
              </label>
              <select
                value={userTypeLabel}
                onChange={(e) => setUserTypeLabel(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              >
                {userTypeOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Mobile Number
              </label>
              <input
                type="text"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+968 9123 4567"
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@transport.com"
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Designation
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder={userType === 'driver' ? 'e.g. Driver - Light Vehicle' : 'Staff'}
                className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>

            {userType !== 'driver' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Assigned Store / Location
                </label>
                <select
                  value={assignedStore}
                  onChange={(e) => setAssignedStore(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                >
                  <option value="">All / Unassigned</option>
                  {storeOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {userType === 'driver' && (
              <>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Vehicle / Plate No
                  </label>
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    placeholder="e.g. 12345 B"
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Vehicle Type
                  </label>
                  <input
                    type="text"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    placeholder="e.g. Hiace Van / 3-Ton Truck"
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    License Number
                  </label>
                  <input
                    type="text"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    placeholder="Optional license #"
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                    Driver Notes
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. Outsourced / Route"
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
              </>
            )}
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>{userType === 'driver' ? 'Add Driver' : t.addUser}</span>
          </button>
        </form>

        {/* Search & Directory */}
        <div className="pt-4 border-t border-slate-200 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.searchEmployee}
            </label>
            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by ID, name, mobile, or vehicle plate..."
                className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {viewFilter === 'drivers' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {filteredUsers.map((d) => (
                <div
                  key={d.employeeId}
                  className={`border rounded-2xl p-4 space-y-3 transition-all ${
                    d.isActive ? 'bg-slate-50 border-slate-200' : 'bg-slate-100/70 border-slate-200 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm leading-tight">{d.fullName}</h4>
                        <span className="font-mono text-[11px] text-slate-500">ID: {d.employeeId}</span>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        d.isActive
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {d.isActive ? <ShieldCheck className="w-3 h-3" /> : <ShieldOff className="w-3 h-3" />}
                      {d.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600">
                    <p className="font-medium text-slate-700">{d.designation}</p>
                    <p className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400" />
                      <span>{d.mobile || 'No mobile set'}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span className="truncate">{d.email || 'No email set'}</span>
                    </p>
                    <p>
                      <strong>Vehicle:</strong> {d.vehicleNumber || 'Not set'}
                      {d.vehicleType ? ` (${d.vehicleType})` : ''}
                    </p>
                    {d.licenseNumber && (
                      <p>
                        <strong>License:</strong> {d.licenseNumber}
                      </p>
                    )}
                    {d.notes && (
                      <p className="text-[11px] text-slate-500 italic">{d.notes}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setEditingUser({ ...d })}
                      className="px-3 py-1.5 bg-white hover:bg-blue-50 border border-slate-300 text-blue-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteUser(d.employeeId)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-all"
                      title="Delete driver"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredUsers.map((u) => (
                <div key={u.employeeId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{u.fullName}</span>
                      <span className="font-mono text-xs text-slate-500">({u.employeeId})</span>
                      <span
                        className={`px-2 py-0.5 rounded text-xs uppercase font-medium ${
                          u.userType === 'driver'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.userTypeLabel || ROLE_DISPLAY_NAMES[u.userType]}
                      </span>
                      {!u.isActive && (
                        <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded text-[10px] uppercase font-bold">
                          Inactive
                        </span>
                      )}
                      {u.location && (
                        <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium">
                          {u.location}
                        </span>
                      )}
                      {u.vehicleNumber && (
                        <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded text-xs font-medium">
                          {u.vehicleNumber}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {u.designation} · {u.email} · {u.mobile}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => setEditingUser({ ...u })}
                      className="p-2 text-blue-700 hover:bg-blue-50 rounded-xl transition-all"
                      title="Edit details"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {u.employeeId !== '118485' && (
                      <button
                        type="button"
                        onClick={() => onDeleteUser(u.employeeId)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-xl transition-all"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-xs text-slate-400 pt-2">
          Deactivation preserves historical digital acknowledgments. Only Admin can modify users and driver details.
        </p>
      </div>

      {/* Edit User / Driver Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Edit {editingUser.userType === 'driver' ? 'Driver' : 'User'} Details
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <p className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs">
                {editError}
              </p>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser.fullName}
                    onChange={(e) => setEditingUser({ ...editingUser, fullName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Employee ID
                  </label>
                  <input
                    type="text"
                    disabled
                    value={editingUser.employeeId}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl text-sm text-slate-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={editingUser.mobile}
                    onChange={(e) => setEditingUser({ ...editingUser, mobile: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editingUser.email}
                    onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={editingUser.designation}
                    onChange={(e) => setEditingUser({ ...editingUser, designation: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    {t.userType}
                  </label>
                  <select
                    value={
                      editingUser.userTypeLabel || ROLE_DISPLAY_NAMES[editingUser.userType]
                    }
                    onChange={(e) => {
                      const nextLabel = e.target.value;
                      setEditingUser({
                        ...editingUser,
                        userTypeLabel: nextLabel,
                        userType: inferUserRoleFromLabel(nextLabel),
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  >
                    {Array.from(
                      new Set([
                        ...userTypeOptions,
                        ...(editingUser.userTypeLabel ? [editingUser.userTypeLabel] : []),
                      ])
                    ).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                {editingUser.userType !== 'driver' && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                      Assigned Store / Location
                    </label>
                    <select
                      value={editingUser.store || editingUser.location || ''}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          location: e.target.value || undefined,
                          store: e.target.value || undefined,
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                    >
                      <option value="">All / Unassigned</option>
                      {Array.from(
                        new Set([
                          ...storeOptions,
                          ...(editingUser.store ? [editingUser.store] : []),
                          ...(editingUser.location ? [editingUser.location] : []),
                        ])
                      )
                        .filter(Boolean)
                        .map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Vehicle / Plate Number
                  </label>
                  <input
                    type="text"
                    value={editingUser.vehicleNumber || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, vehicleNumber: e.target.value })}
                    placeholder="e.g. 12345 B"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    Vehicle Type
                  </label>
                  <input
                    type="text"
                    value={editingUser.vehicleType || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, vehicleType: e.target.value })}
                    placeholder="e.g. Light Van / 3-Ton"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                    License Number
                  </label>
                  <input
                    type="text"
                    value={editingUser.licenseNumber || ''}
                    onChange={(e) => setEditingUser({ ...editingUser, licenseNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <input
                    id="edit-active-toggle"
                    type="checkbox"
                    checked={editingUser.isActive}
                    onChange={(e) => setEditingUser({ ...editingUser, isActive: e.target.checked })}
                    className="w-4 h-4 accent-[#1e40af]"
                  />
                  <label htmlFor="edit-active-toggle" className="text-xs font-semibold text-slate-700">
                    Active (available for ticket assignment)
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={editingUser.notes || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, notes: e.target.value })}
                  placeholder="Optional notes (route, shifts, outsourced info...)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:border-blue-600"
                />
              </div>

              {pwdResetStatus && (
                <p className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium">
                  {pwdResetStatus}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                {onResetUserPassword ? (
                  <button
                    type="button"
                    disabled={isResettingPwd}
                    onClick={async () => {
                      setIsResettingPwd(true);
                      setEditError('');
                      setPwdResetStatus('');
                      try {
                        await onResetUserPassword(editingUser.employeeId);
                        setPwdResetStatus(
                          `Password reset to default (${editingUser.employeeId}123). Next login will require setting a new strong password.`
                        );
                      } catch (err) {
                        setEditError(
                          err instanceof Error ? err.message : 'Failed to reset user password.'
                        );
                      } finally {
                        setIsResettingPwd(false);
                      }
                    }}
                    className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isResettingPwd ? 'Resetting...' : 'Reset Password to Default'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUser(null);
                      setPwdResetStatus('');
                      setEditError('');
                    }}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#1e40af] hover:bg-blue-800 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
