import React, { useState } from 'react';
import { LocationItem, Language } from '../types';
import { translations } from '../i18n/translations';
import { MapPin, Plus, ChevronRight, Trash2 } from 'lucide-react';

interface LocationsViewProps {
  locations: (LocationItem | string)[];
  onAddLocation: (loc: LocationItem) => void;
  onDeleteLocation: (id: string) => void;
  lang: Language;
}

export const LocationsView: React.FC<LocationsViewProps> = ({
  locations,
  onAddLocation,
  onDeleteLocation,
  lang,
}) => {
  const t = translations[lang];
  const [newLocName, setNewLocName] = useState('');
  const [showList, setShowList] = useState(false);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) return;
    onAddLocation({
      id: 'loc_' + Math.random().toString(36).substr(2, 9),
      name: newLocName.trim(),
    });
    setNewLocName('');
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.locationMaster}</h2>
          <p className="text-xs text-slate-500 mt-1">{locations.length} locations registered</p>
        </div>

        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.newLocationName} *
            </label>
            <input
              type="text"
              required
              value={newLocName}
              onChange={(e) => setNewLocName(e.target.value)}
              placeholder="e.g. Muscat Warehouse Hub #4"
              className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          <button
            type="submit"
            className="px-6 py-3 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{t.addLocation}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-slate-200">
          <button
            onClick={() => setShowList(!showList)}
            className="flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-blue-700 transition-all"
          >
            <ChevronRight className={`w-4 h-4 transition-transform ${showList ? 'rotate-90' : ''}`} />
            <span>{t.viewLocationList}</span>
          </button>

          {showList && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {locations.map((loc, idx) => {
                const name = typeof loc === 'string' ? loc : loc.name;
                const id = typeof loc === 'string' ? `loc_${idx}` : loc.id;
                return (
                  <div key={id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs font-medium text-slate-700">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>{name}</span>
                    </div>
                    <button
                      onClick={() => onDeleteLocation(id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
