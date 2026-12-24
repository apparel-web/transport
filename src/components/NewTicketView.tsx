import React, { useState, useEffect, useMemo } from 'react';
import {
  MovementTicket,
  Language,
  LocationItem,
  StoreItem,
  UserSession,
  PortalUser,
  HandoverDetails,
  EmployeeInfo,
} from '../types';
import { translations } from '../i18n/translations';
import {
  CheckCircle2,
  AlertCircle,
  Send,
  Check,
  X,
  Lock,
  Printer,
  Plus,
  PackageCheck,
  Tag,
  Loader2,
  Store,
  MapPin,
} from 'lucide-react';
import { TicketPrintVoucher } from './TicketQrCode';
import { downloadTicketPdf } from '../services/ticketPdfService';
import { formatTicketDateTime } from './MovementInfographic';
import { isStoreStatusActive } from '../services/googleDriveService';
import { InlineHandoverForm } from './InlineHandoverForm';

interface NewTicketViewProps {
  locations: LocationItem[];
  stores: StoreItem[];
  users: PortalUser[];
  session: UserSession;
  onSubmitTicket: (
    ticket: Omit<MovementTicket, 'id' | 'ticketNumber' | 'createdAt' | 'status'>
  ) => MovementTicket;
  lang: Language;
}

interface StoreCatalogOption {
  storeName: string;
  locationName: string;
  brandName: string;
  email?: string;
  mobile?: string;
}

function normalizeLookupKey(value?: string): string {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function inferLocationAndBrand(rawName: string): { locationName: string; brandName: string } {
  const clean = rawName.trim();
  if (!clean) return { locationName: '', brandName: '' };

  const codePrefix = clean.match(/^([A-Z0-9]{2,5})\s+(.+)$/);
  if (codePrefix) {
    return {
      brandName: codePrefix[1].trim(),
      locationName: codePrefix[2].trim(),
    };
  }

  const dashSplit = clean.match(/^(Store\s*#\d+)\s*-\s*(.+)$/i);
  if (dashSplit) {
    return {
      locationName: dashSplit[1].trim(),
      brandName: dashSplit[2].trim(),
    };
  }

  return { locationName: clean, brandName: clean };
}

function findContactForStore(
  name: string,
  stores: StoreItem[],
  users: PortalUser[],
  brand?: string,
  storeLocation?: string
): { mobile: string; email: string } {
  const clean = name.trim().toLowerCase();
  const cleanBrand = (brand || '').trim().toLowerCase();
  const cleanLoc = (storeLocation || '').trim().toLowerCase();

  if (cleanLoc && cleanBrand) {
    const exactPair = stores.find(
      (s) =>
        (s.storeLocation || '').trim().toLowerCase() === cleanLoc &&
        (s.brand || '').trim().toLowerCase() === cleanBrand &&
        Boolean(s.mobile || s.email)
    );
    if (exactPair) {
      return {
        mobile: exactPair.mobile || '',
        email: exactPair.email || '',
      };
    }
  }

  if (!clean) return { mobile: '', email: '' };

  const storeMatch = stores.find((s) => s.name.trim().toLowerCase() === clean);
  if (storeMatch && (storeMatch.mobile || storeMatch.email)) {
    return {
      mobile: storeMatch.mobile || '',
      email: storeMatch.email || '',
    };
  }

  const userMatch = users.find(
    (u) =>
      (u.location && u.location.trim().toLowerCase() === clean) ||
      (u.store && u.store.trim().toLowerCase() === clean) ||
      (cleanLoc && u.location && u.location.trim().toLowerCase() === cleanLoc)
  );
  if (userMatch) {
    return {
      mobile: userMatch.mobile || '',
      email: userMatch.email || '',
    };
  }

  return { mobile: '', email: '' };
}

function findEmployeeForStore(
  name: string,
  users: PortalUser[],
  storeLocation?: string
): EmployeeInfo | undefined {
  const clean = name.trim().toLowerCase();
  const cleanLoc = (storeLocation || '').trim().toLowerCase();
  if (!clean && !cleanLoc) return undefined;
  const match = users.find(
    (u) =>
      (clean && u.location && u.location.trim().toLowerCase() === clean) ||
      (clean && u.store && u.store.trim().toLowerCase() === clean) ||
      (cleanLoc && u.location && u.location.trim().toLowerCase() === cleanLoc)
  );
  if (!match) return undefined;
  return {
    employeeId: match.employeeId,
    fullName: match.fullName,
    designation: match.designation || 'Staff',
    mobile: match.mobile || '',
  };
}

interface LocationBrandSelectorProps {
  title: string;
  accent?: 'slate' | 'amber' | 'orange';
  locationsList: string[];
  brandsList: string[];
  selectedLocation: string;
  selectedBrand: string;
  resolvedStoreName: string;
  lockedLocation?: boolean;
  lockedBrand?: boolean;
  locationLabel: string;
  brandLabel: string;
  onLocationChange: (loc: string) => void;
  onBrandChange: (brand: string) => void;
}

const LocationBrandSelector: React.FC<LocationBrandSelectorProps> = ({
  title,
  accent = 'slate',
  locationsList,
  brandsList,
  selectedLocation,
  selectedBrand,
  resolvedStoreName,
  lockedLocation = false,
  lockedBrand = false,
  locationLabel,
  brandLabel,
  onLocationChange,
  onBrandChange,
}) => {
  const boxClass =
    accent === 'amber'
      ? 'bg-amber-50/40 border-amber-200'
      : accent === 'orange'
        ? 'bg-orange-50/40 border-orange-200'
        : 'bg-slate-50/70 border-slate-200';
  const titleClass =
    accent === 'amber'
      ? 'text-amber-800'
      : accent === 'orange'
        ? 'text-orange-800'
        : 'text-slate-700';
  const activeBorderClass =
    accent === 'amber'
      ? 'border-amber-300 focus:border-amber-600'
      : accent === 'orange'
        ? 'border-orange-300 focus:border-orange-600'
        : 'border-slate-300 focus:border-blue-600';

  const hasDistinctResolvedName =
    resolvedStoreName &&
    resolvedStoreName.toLowerCase() !== selectedLocation.toLowerCase() &&
    resolvedStoreName.toLowerCase() !== selectedBrand.toLowerCase();

  return (
    <div className={`border rounded-xl p-3.5 space-y-2.5 ${boxClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${titleClass}`}>
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span>{title}</span>
          {(lockedLocation || lockedBrand) && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-full text-[10px] font-semibold normal-case">
              <Lock className="w-2.5 h-2.5" />
              Locked
            </span>
          )}
        </span>
        {hasDistinctResolvedName && (
          <span
            className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-md truncate max-w-[220px]"
            title={resolvedStoreName}
          >
            {resolvedStoreName}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            {locationLabel}
          </label>
          <select
            value={selectedLocation}
            disabled={lockedLocation}
            onChange={(e) => onLocationChange(e.target.value)}
            className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none ${
              lockedLocation
                ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-not-allowed'
                : `bg-white text-slate-800 ${activeBorderClass}`
            }`}
          >
            {selectedLocation && !locationsList.includes(selectedLocation) && (
              <option value={selectedLocation}>{selectedLocation}</option>
            )}
            {locationsList.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            {brandLabel}
          </label>
          <select
            value={selectedBrand}
            disabled={lockedBrand || brandsList.length === 0}
            onChange={(e) => onBrandChange(e.target.value)}
            className={`w-full px-3 py-2 border rounded-xl text-sm focus:outline-none ${
              lockedBrand || brandsList.length === 0
                ? 'bg-slate-100 border-slate-300 text-slate-500 cursor-not-allowed'
                : `bg-white text-slate-800 ${activeBorderClass}`
            }`}
          >
            {selectedBrand && !brandsList.includes(selectedBrand) && (
              <option value={selectedBrand}>{selectedBrand}</option>
            )}
            {brandsList.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

export const NewTicketView: React.FC<NewTicketViewProps> = ({
  locations,
  stores,
  users,
  session,
  onSubmitTicket,
  lang,
}) => {
  const t = translations[lang];

  // Build unified active-only catalog from Store Contacts (Col A = Store Status, Col C = Brand Name, Col D = Location, Col F = Store Name)
  const catalog: StoreCatalogOption[] = useMemo(() => {
    const entries: StoreCatalogOption[] = [];
    const seenStoreNames = new Set<string>();
    const knownLocations = new Map<string, string>();
    const activeStores = stores.filter((s) => isStoreStatusActive(s.status));
    const hasExplicitMetadata = activeStores.some((s) =>
      Boolean(s.storeLocation?.trim() && s.brand?.trim())
    );

    activeStores.forEach((s) => {
      const storeName = s.name.trim();
      if (!storeName) return;
      const inferred = inferLocationAndBrand(storeName);
      const rawLoc = (s.storeLocation || inferred.locationName).trim().replace(/\s+/g, ' ');
      const locKey = normalizeLookupKey(rawLoc);
      if (locKey && !knownLocations.has(locKey)) {
        knownLocations.set(locKey, rawLoc);
      }
      const locationName = knownLocations.get(locKey) || rawLoc;
      const brandName = (s.brand || inferred.brandName).trim().replace(/\s+/g, ' ');
      entries.push({
        storeName,
        locationName,
        brandName,
        email: s.email,
        mobile: s.mobile,
      });
      seenStoreNames.add(normalizeLookupKey(storeName));
    });

    // Only append legacy Location items when Store Contacts metadata isn't synced yet
    if (!hasExplicitMetadata) {
      locations.forEach((loc) => {
        const cleanName = loc.name.trim();
        if (!cleanName) return;
        const key = normalizeLookupKey(cleanName);
        if (seenStoreNames.has(key)) return;
        const inferred = inferLocationAndBrand(cleanName);
        const locKey = normalizeLookupKey(inferred.locationName);
        if (locKey && !knownLocations.has(locKey)) {
          knownLocations.set(locKey, inferred.locationName);
        }
        entries.push({
          storeName: cleanName,
          locationName: knownLocations.get(locKey) || inferred.locationName,
          brandName: inferred.brandName,
        });
        seenStoreNames.add(key);
      });
    }

    return entries;
  }, [stores, locations]);

  const uniqueLocations = useMemo(() => {
    const map = new Map<string, string>();
    catalog.forEach((c) => {
      const key = normalizeLookupKey(c.locationName);
      if (key && !map.has(key)) {
        map.set(key, c.locationName);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [catalog]);

  const getBrandsForLocation = (locName: string): string[] => {
    const targetKey = normalizeLookupKey(locName);
    const map = new Map<string, string>();
    catalog.forEach((c) => {
      if (normalizeLookupKey(c.locationName) === targetKey && c.brandName) {
        const brandKey = normalizeLookupKey(c.brandName);
        if (brandKey && !map.has(brandKey)) {
          map.set(brandKey, c.brandName);
        }
      }
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  };

  const resolveCatalogItem = (locName: string, brandName: string): StoreCatalogOption | undefined => {
    const locKey = normalizeLookupKey(locName);
    const brandKey = normalizeLookupKey(brandName);
    return (
      catalog.find(
        (c) =>
          normalizeLookupKey(c.locationName) === locKey &&
          normalizeLookupKey(c.brandName) === brandKey
      ) || catalog.find((c) => normalizeLookupKey(c.locationName) === locKey)
    );
  };

  // Resolve locked origin for non-admin users with assigned location/store
  const lockedOriginInfo = useMemo(() => {
    const rawAssigned = (session.store || session.location || '').trim();
    const isLocked = session.role !== 'admin' && Boolean(rawAssigned);
    if (!isLocked || !rawAssigned) {
      return { isLockedLocation: false, isLockedBrand: false, location: '', brand: '', storeName: '' };
    }
    const cleanLoc = (session.location || rawAssigned).trim().toLowerCase();
    const cleanStore = (session.store || rawAssigned).trim().toLowerCase();

    const exactStore = catalog.find(
      (c) =>
        c.storeName.toLowerCase() === cleanStore || c.storeName.toLowerCase() === cleanLoc
    );
    if (exactStore) {
      return {
        isLockedLocation: true,
        isLockedBrand: true,
        location: exactStore.locationName,
        brand: exactStore.brandName,
        storeName: exactStore.storeName,
      };
    }

    const locMatches = catalog.filter(
      (c) =>
        c.locationName.toLowerCase() === cleanLoc || c.locationName.toLowerCase() === cleanStore
    );
    if (locMatches.length > 0) {
      const storeMatch = cleanStore
        ? locMatches.find(
            (c) =>
              c.storeName.toLowerCase() === cleanStore ||
              c.brandName.toLowerCase() === cleanStore
          )
        : undefined;
      return {
        isLockedLocation: true,
        isLockedBrand: Boolean(storeMatch),
        location: locMatches[0].locationName,
        brand: storeMatch ? storeMatch.brandName : locMatches[0].brandName,
        storeName: storeMatch ? storeMatch.storeName : '',
      };
    }

    const inferred = inferLocationAndBrand(rawAssigned);
    return {
      isLockedLocation: true,
      isLockedBrand: true,
      location: inferred.locationName,
      brand: inferred.brandName,
      storeName: rawAssigned,
    };
  }, [session.role, session.location, session.store, catalog]);

  const [originLoc, setOriginLoc] = useState(
    () => lockedOriginInfo.location || uniqueLocations[0] || ''
  );
  const [originBrand, setOriginBrand] = useState(() => {
    if (lockedOriginInfo.brand) return lockedOriginInfo.brand;
    const firstLoc = lockedOriginInfo.location || uniqueLocations[0] || '';
    const brands = getBrandsForLocation(firstLoc);
    return brands[0] || '';
  });

  const [destLoc, setDestLoc] = useState(() => uniqueLocations[1] || uniqueLocations[0] || '');
  const [destBrand, setDestBrand] = useState(() => {
    const firstLoc = uniqueLocations[1] || uniqueLocations[0] || '';
    const brands = getBrandsForLocation(firstLoc);
    return brands[0] || '';
  });

  const [useOriginFacilitating, setUseOriginFacilitating] = useState(false);
  const [originFacLoc, setOriginFacLoc] = useState(() => {
    if (session.store) {
      const match = catalog.find(
        (c) => c.storeName.toLowerCase() === session.store?.trim().toLowerCase()
      );
      if (match) return match.locationName;
    }
    return uniqueLocations[0] || '';
  });
  const [originFacBrand, setOriginFacBrand] = useState('');

  const [useDestFacilitating, setUseDestFacilitating] = useState(false);
  const [destFacLoc, setDestFacLoc] = useState(() => uniqueLocations[1] || uniqueLocations[0] || '');
  const [destFacBrand, setDestFacBrand] = useState('');

  const [isOriginHandedOver, setIsOriginHandedOver] = useState(false);
  const [isDestHandedOver, setIsDestHandedOver] = useState(false);
  const emptyHandover = (): HandoverDetails => ({
    employeeId: '',
    fullName: '',
    designation: '',
    mobile: '',
    handedOverAt: new Date().toISOString(),
  });
  const [originHandover, setOriginHandover] = useState<HandoverDetails>(emptyHandover);
  const [destHandover, setDestHandover] = useState<HandoverDetails>(emptyHandover);
  const [cartons, setCartons] = useState(1);
  const [properlyPacked, setProperlyPacked] = useState(false);
  const [properlyMarked, setProperlyMarked] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [lastCreatedTicket, setLastCreatedTicket] = useState<MovementTicket | null>(null);
  const [printedAt, setPrintedAt] = useState(() => formatTicketDateTime(new Date().toISOString()));
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const canSubmit = properlyPacked && properlyMarked;

  // Keep Origin Location & Brand synced when catalog or locked session updates
  useEffect(() => {
    if (lockedOriginInfo.isLockedLocation) {
      setOriginLoc(lockedOriginInfo.location);
      if (lockedOriginInfo.isLockedBrand) {
        setOriginBrand(lockedOriginInfo.brand);
      } else {
        const validBrands = getBrandsForLocation(lockedOriginInfo.location);
        if (validBrands.length > 0 && !validBrands.includes(originBrand)) {
          setOriginBrand(validBrands[0]);
        }
      }
      return;
    }

    if (uniqueLocations.length > 0) {
      const nextLoc = uniqueLocations.includes(originLoc) ? originLoc : uniqueLocations[0];
      if (nextLoc !== originLoc) setOriginLoc(nextLoc);
      const validBrands = getBrandsForLocation(nextLoc);
      if (validBrands.length > 0 && !validBrands.includes(originBrand)) {
        setOriginBrand(validBrands[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniqueLocations, catalog, lockedOriginInfo]);

  // Keep Destination Location & Brand valid when catalog updates
  useEffect(() => {
    if (uniqueLocations.length === 0) return;
    const nextLoc = uniqueLocations.includes(destLoc)
      ? destLoc
      : uniqueLocations.find((l) => l !== originLoc) || uniqueLocations[0];
    if (nextLoc !== destLoc) setDestLoc(nextLoc);
    const validBrands = getBrandsForLocation(nextLoc);
    if (validBrands.length > 0 && !validBrands.includes(destBrand)) {
      const altBrand =
        nextLoc === originLoc ? validBrands.find((b) => b !== originBrand) : undefined;
      setDestBrand(altBrand || validBrands[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniqueLocations, catalog, destLoc, originLoc, originBrand]);

  // Keep Origin & Destination Facilitating Store Location & Brand valid
  useEffect(() => {
    if (uniqueLocations.length === 0) return;
    const nextOrigFacLoc = uniqueLocations.includes(originFacLoc)
      ? originFacLoc
      : originLoc || uniqueLocations[0];
    if (nextOrigFacLoc !== originFacLoc) setOriginFacLoc(nextOrigFacLoc);
    const origFacBrands = getBrandsForLocation(nextOrigFacLoc);
    if (origFacBrands.length > 0 && !origFacBrands.includes(originFacBrand)) {
      setOriginFacBrand(origFacBrands[0]);
    }

    const nextDestFacLoc = uniqueLocations.includes(destFacLoc)
      ? destFacLoc
      : destLoc || uniqueLocations[0];
    if (nextDestFacLoc !== destFacLoc) setDestFacLoc(nextDestFacLoc);
    const destFacBrands = getBrandsForLocation(nextDestFacLoc);
    if (destFacBrands.length > 0 && !destFacBrands.includes(destFacBrand)) {
      setDestFacBrand(destFacBrands[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uniqueLocations, catalog, originFacLoc, destFacLoc, originLoc, destLoc]);

  const handleOriginLocationChange = (newLoc: string) => {
    setOriginLoc(newLoc);
    const brands = getBrandsForLocation(newLoc);
    if (brands.length > 0 && !brands.includes(originBrand)) {
      setOriginBrand(brands[0]);
    } else if (brands.length === 0) {
      setOriginBrand('');
    }
  };

  const handleDestLocationChange = (newLoc: string) => {
    setDestLoc(newLoc);
    const brands = getBrandsForLocation(newLoc);
    if (brands.length > 0 && !brands.includes(destBrand)) {
      setDestBrand(brands[0]);
    } else if (brands.length === 0) {
      setDestBrand('');
    }
  };

  const handleOriginFacLocationChange = (newLoc: string) => {
    setOriginFacLoc(newLoc);
    const brands = getBrandsForLocation(newLoc);
    if (brands.length > 0 && !brands.includes(originFacBrand)) {
      setOriginFacBrand(brands[0]);
    } else if (brands.length === 0) {
      setOriginFacBrand('');
    }
  };

  const handleDestFacLocationChange = (newLoc: string) => {
    setDestFacLoc(newLoc);
    const brands = getBrandsForLocation(newLoc);
    if (brands.length > 0 && !brands.includes(destFacBrand)) {
      setDestFacBrand(brands[0]);
    } else if (brands.length === 0) {
      setDestFacBrand('');
    }
  };

  const resolvedOriginOption = resolveCatalogItem(originLoc, originBrand);
  const resolvedDestOption = resolveCatalogItem(destLoc, destBrand);
  const resolvedOriginFacOption = resolveCatalogItem(originFacLoc, originFacBrand);
  const resolvedDestFacOption = resolveCatalogItem(destFacLoc, destFacBrand);

  const origin =
    lockedOriginInfo.isLockedLocation && lockedOriginInfo.storeName
      ? lockedOriginInfo.storeName
      : resolvedOriginOption?.storeName || originBrand || originLoc;
  const destination = resolvedDestOption?.storeName || destBrand || destLoc;
  const originFacStore = resolvedOriginFacOption?.storeName || originFacBrand || originFacLoc;
  const destFacStore = resolvedDestFacOption?.storeName || destFacBrand || destFacLoc;

  const originBrands = getBrandsForLocation(originLoc);
  const destBrands = getBrandsForLocation(destLoc);
  const originFacBrands = getBrandsForLocation(originFacLoc);
  const destFacBrands = getBrandsForLocation(destFacLoc);

  const handleNewTicket = () => {
    setLastCreatedTicket(null);
    setErrorMessage('');
    setRemarks('');
    setCartons(1);
    setUseOriginFacilitating(false);
    setUseDestFacilitating(false);
    setIsOriginHandedOver(false);
    setIsDestHandedOver(false);
    setOriginHandover(emptyHandover());
    setDestHandover(emptyHandover());
    setProperlyPacked(false);
    setProperlyMarked(false);
  };

  const handleDownloadPdf = async () => {
    if (!lastCreatedTicket) return;
    setIsDownloadingPdf(true);
    try {
      setPrintedAt(formatTicketDateTime(new Date().toISOString()));
      await downloadTicketPdf(lastCreatedTicket, session.email, session.mobile, stores);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!properlyPacked || !properlyMarked) {
      setErrorMessage("Without properly packed or properly marked, shipment can't be arranged.");
      return;
    }
    if (!origin || !destination) {
      setErrorMessage('Please select Location and Brand for both Origin and Final Destination.');
      return;
    }
    if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
      setErrorMessage('Origin and Final Destination cannot be the same store.');
      return;
    }
    if (!Number.isInteger(Number(cartons)) || Number(cartons) < 1) {
      setErrorMessage('Cartons must be a whole number of at least 1.');
      return;
    }

    if (useOriginFacilitating && !originFacStore) {
      setErrorMessage('Please select Location and Brand for Facilitating Store at Origin.');
      return;
    }
    if (useDestFacilitating && !destFacStore) {
      setErrorMessage('Please select Location and Brand for Facilitating Store at Final Destination.');
      return;
    }

    if (useOriginFacilitating && isOriginHandedOver) {
      if (!originHandover.employeeId.trim() || !originHandover.fullName.trim()) {
        setErrorMessage('Please enter Employee ID / Number and Name for Origin Facilitating Store handover.');
        return;
      }
    }
    if (useDestFacilitating && isDestHandedOver) {
      if (!destHandover.employeeId.trim() || !destHandover.fullName.trim()) {
        setErrorMessage('Please enter Employee ID / Number and Name for Final Destination Facilitating Store handover.');
        return;
      }
    }

    const sessionUser = users.find((u) => u.employeeId === session.employeeId);
    const creatorInfo: EmployeeInfo = {
      employeeId: session.employeeId,
      fullName: session.fullName,
      designation: session.designation || sessionUser?.designation || 'Staff',
      mobile: session.mobile || sessionUser?.mobile || '',
    };

    const originContact = findContactForStore(origin, stores, users, originBrand, originLoc);
    const destContact = findContactForStore(destination, stores, users, destBrand, destLoc);
    const originEmployee = findEmployeeForStore(origin, users, originLoc) || creatorInfo;
    const destinationEmployee = findEmployeeForStore(destination, users, destLoc);
    const originFacContact = useOriginFacilitating
      ? findContactForStore(originFacStore, stores, users, originFacBrand, originFacLoc)
      : { mobile: '', email: '' };
    const destFacContact = useDestFacilitating
      ? findContactForStore(destFacStore, stores, users, destFacBrand, destFacLoc)
      : { mobile: '', email: '' };

    const created = onSubmitTicket({
      origin,
      destination,
      useFacilitatingStore: useOriginFacilitating || useDestFacilitating,
      useOriginFacilitating,
      originFacilitatingStore: useOriginFacilitating ? originFacStore : '',
      originFacilitatingContactMobile: useOriginFacilitating ? originFacContact.mobile : '',
      originFacilitatingContactEmail: useOriginFacilitating ? originFacContact.email : '',
      ...(useOriginFacilitating && isOriginHandedOver
        ? { originHandover: { ...originHandover, handedOverAt: new Date().toISOString() } }
        : {}),
      useDestFacilitating,
      destFacilitatingStore: useDestFacilitating ? destFacStore : '',
      destFacilitatingContactMobile: useDestFacilitating ? destFacContact.mobile : '',
      destFacilitatingContactEmail: useDestFacilitating ? destFacContact.email : '',
      ...(useDestFacilitating && isDestHandedOver
        ? { destHandover: { ...destHandover, handedOverAt: new Date().toISOString() } }
        : {}),
      store: useOriginFacilitating ? originFacStore : useDestFacilitating ? destFacStore : '',
      cartons: Number(cartons),
      properlyPacked,
      properlyMarked,
      remarks: remarks.trim(),
      createdBy: creatorInfo.fullName,
      createdByEmployeeId: creatorInfo.employeeId,
      createdByDesignation: creatorInfo.designation,
      createdByMobile: creatorInfo.mobile,
      originEmployee,
      ...(destinationEmployee ? { destinationEmployee } : {}),
      workflowStage:
        useOriginFacilitating && isOriginHandedOver
          ? 'handed_over_to_origin_facilitating'
          : 'ticket_raised',
      contactEmail: originContact.email || session.email,
      contactMobile: originContact.mobile || session.mobile,
      originContactMobile: originContact.mobile || session.mobile,
      originContactEmail: originContact.email || session.email,
      destinationContactMobile: destContact.mobile,
      destinationContactEmail: destContact.email,
      storeContactMobile: useOriginFacilitating ? originFacContact.mobile : '',
      storeContactEmail: useOriginFacilitating ? originFacContact.email : '',
    });
    setPrintedAt(formatTicketDateTime(new Date().toISOString()));
    setLastCreatedTicket(created);
    setRemarks('');
    setCartons(1);
    setUseOriginFacilitating(false);
    setUseDestFacilitating(false);
    setIsOriginHandedOver(false);
    setIsDestHandedOver(false);
    setOriginHandover(emptyHandover());
    setDestHandover(emptyHandover());
    setProperlyPacked(false);
    setProperlyMarked(false);
  };

  if (lastCreatedTicket) {
    return (
      <div className="max-w-4xl mx-auto pb-12 space-y-5">
        <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-semibold mb-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Ticket Submitted Successfully
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-mono text-[#0c2340] tracking-wider">
              {lastCreatedTicket.ticketNumber}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isDownloadingPdf}
              onClick={handleDownloadPdf}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-400 text-white font-semibold rounded-xl text-sm shadow-sm transition-all flex items-center gap-2"
            >
              {isDownloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>{isDownloadingPdf ? 'Generating PDF...' : 'Print / Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={handleNewTicket}
              className="px-5 py-2.5 bg-[#1e40af] hover:bg-blue-800 text-white font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>New Ticket</span>
            </button>
          </div>
        </div>

        <TicketPrintVoucher
          ticket={lastCreatedTicket}
          stores={stores}
          users={users}
          printedAt={printedAt}
          fallbackEmail={session.email}
          fallbackMobile={session.mobile}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto pb-12 space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold text-slate-900">{t.createMovementRequest}</h2>
          {lockedOriginInfo.isLockedLocation && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-full text-xs font-semibold">
              <Lock className="w-3 h-3" />
              Locked to your origin: {origin}
            </span>
          )}
        </div>

        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-center gap-2 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-5">
              <LocationBrandSelector
                title={t.origin}
                locationsList={uniqueLocations}
                brandsList={originBrands}
                selectedLocation={originLoc}
                selectedBrand={originBrand}
                resolvedStoreName={origin}
                lockedLocation={lockedOriginInfo.isLockedLocation}
                lockedBrand={lockedOriginInfo.isLockedBrand}
                locationLabel={t.storeLocation}
                brandLabel={t.brand}
                onLocationChange={handleOriginLocationChange}
                onBrandChange={setOriginBrand}
              />
            </div>

            <div className="lg:col-span-5">
              <LocationBrandSelector
                title={t.finalDestination}
                locationsList={uniqueLocations}
                brandsList={destBrands}
                selectedLocation={destLoc}
                selectedBrand={destBrand}
                resolvedStoreName={destination}
                locationLabel={t.storeLocation}
                brandLabel={t.brand}
                onLocationChange={handleDestLocationChange}
                onBrandChange={setDestBrand}
              />
            </div>

            <div className="lg:col-span-2 bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                {t.cartons}
              </label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={cartons}
                onChange={(e) => setCartons(Number(e.target.value))}
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm font-semibold focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* Side-by-side Facilitating Store checkboxes (BELOW dropdowns, default OFF) */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-amber-200 bg-amber-50/60 border border-amber-200 rounded-xl overflow-hidden">
              <label className="flex items-center gap-3 p-3.5 cursor-pointer hover:bg-amber-50 transition-colors">
                <input
                  type="checkbox"
                  checked={useOriginFacilitating}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseOriginFacilitating(checked);
                    if (checked && !originFacLoc && originLoc) {
                      handleOriginFacLocationChange(originLoc);
                    }
                    if (!checked) {
                      setIsOriginHandedOver(false);
                      setOriginHandover(emptyHandover());
                    }
                  }}
                  className="w-4 h-4 accent-amber-600 rounded cursor-pointer shrink-0"
                />
                <Store className="w-4 h-4 text-amber-600 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
                    Use Facilitating Store at Origin
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Origin hands over to facilitating store before driver pickup
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3.5 cursor-pointer hover:bg-orange-50/80 transition-colors">
                <input
                  type="checkbox"
                  checked={useDestFacilitating}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseDestFacilitating(checked);
                    if (checked && !destFacLoc && destLoc) {
                      handleDestFacLocationChange(destLoc);
                    }
                    if (!checked) {
                      setIsDestHandedOver(false);
                      setDestHandover(emptyHandover());
                    }
                  }}
                  className="w-4 h-4 accent-orange-600 rounded cursor-pointer shrink-0"
                />
                <Store className="w-4 h-4 text-orange-600 shrink-0" />
                <div className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
                    Use Facilitating Store at Final Destination
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    Drop-off via facilitating store before final POD
                  </span>
                </div>
              </label>
            </div>

            {(useOriginFacilitating || useDestFacilitating) && (
              <div
                className={`grid grid-cols-1 gap-4 ${
                  useOriginFacilitating && useDestFacilitating ? 'sm:grid-cols-2' : ''
                }`}
              >
                {useOriginFacilitating && (
                  <div className="bg-amber-50/40 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                    <LocationBrandSelector
                      title="Facilitating Store (Origin)"
                      accent="amber"
                      locationsList={uniqueLocations}
                      brandsList={originFacBrands}
                      selectedLocation={originFacLoc}
                      selectedBrand={originFacBrand}
                      resolvedStoreName={originFacStore}
                      locationLabel={t.storeLocation}
                      brandLabel={t.brand}
                      onLocationChange={handleOriginFacLocationChange}
                      onBrandChange={setOriginFacBrand}
                    />

                    <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={isOriginHandedOver}
                        onChange={(e) => {
                          setIsOriginHandedOver(e.target.checked);
                          if (!e.target.checked) setOriginHandover(emptyHandover());
                        }}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                      />
                      <span>Handed over to Facilitating Store (Origin)</span>
                    </label>

                    {isOriginHandedOver && (
                      <InlineHandoverForm
                        value={originHandover}
                        users={users}
                        onChange={setOriginHandover}
                      />
                    )}
                  </div>
                )}

                {useDestFacilitating && (
                  <div className="bg-orange-50/40 border border-orange-200 rounded-xl p-3.5 space-y-2.5">
                    <LocationBrandSelector
                      title="Facilitating Store (Final Destination)"
                      accent="orange"
                      locationsList={uniqueLocations}
                      brandsList={destFacBrands}
                      selectedLocation={destFacLoc}
                      selectedBrand={destFacBrand}
                      resolvedStoreName={destFacStore}
                      locationLabel={t.storeLocation}
                      brandLabel={t.brand}
                      onLocationChange={handleDestFacLocationChange}
                      onBrandChange={setDestFacBrand}
                    />

                    <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-800 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={isDestHandedOver}
                        onChange={(e) => {
                          setIsDestHandedOver(e.target.checked);
                          if (!e.target.checked) setDestHandover(emptyHandover());
                        }}
                        className="w-4 h-4 accent-emerald-600 rounded cursor-pointer shrink-0"
                      />
                      <span>Handed over to Facilitating Store (Final Destination)</span>
                    </label>

                    {isDestHandedOver && (
                      <InlineHandoverForm
                        value={destHandover}
                        users={users}
                        onChange={setDestHandover}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Side-by-side: Properly Packed & Properly Marked with icons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-xl border ${
                    properlyPacked
                      ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <PackageCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
                    {t.properlyPacked}
                  </span>
                  <span className="text-xs text-slate-500">
                    Confirm items are securely packed for transport
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={properlyPacked}
                onClick={() => setProperlyPacked(!properlyPacked)}
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  properlyPacked ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    properlyPacked ? 'translate-x-7 rtl:-translate-x-7' : 'translate-x-0'
                  }`}
                >
                  {properlyPacked ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <X className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <div
                  className={`p-2.5 rounded-xl border ${
                    properlyMarked
                      ? 'bg-emerald-100 border-emerald-200 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
                    {t.properlyMarked}
                  </span>
                  <span className="text-xs text-slate-500">
                    Confirm labels, barcodes, and destination marks are clear
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={properlyMarked}
                onClick={() => setProperlyMarked(!properlyMarked)}
                className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  properlyMarked ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                    properlyMarked ? 'translate-x-7 rtl:-translate-x-7' : 'translate-x-0'
                  }`}
                >
                  {properlyMarked ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <X className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              {t.remarks}
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Additional remarks or instructions..."
              className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-slate-800 text-sm focus:outline-none focus:border-blue-600"
            />
          </div>

          {!canSubmit && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-red-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>Without properly packed or properly marked, shipment can&apos;t be arranged.</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className={`px-6 py-3 font-semibold rounded-xl text-sm shadow-md transition-all flex items-center gap-2 ${
              canSubmit
                ? 'bg-[#1e40af] hover:bg-blue-800 text-white cursor-pointer'
                : 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
            }`}
          >
            <Send className="w-4 h-4" />
            <span>{t.submitTicket}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
