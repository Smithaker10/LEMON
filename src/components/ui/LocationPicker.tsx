import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  MapPin, Search, Navigation, Crosshair, Check, X, Loader2
} from 'lucide-react';
import { OpenStreetMap } from '../map/OpenStreetMap';
import { Button } from '../ui/Button';

interface LocationPickerProps {
  initialAddress?: string;
  initialCoords?: { lat: number; lng: number };
  onLocationSelect: (address: string, coords: { lat: number; lng: number }) => void;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  initialAddress = '',
  initialCoords = { lat: 23.0225, lng: 72.5714 }, // Ahmedabad center
  onLocationSelect
}) => {
  const [address, setAddress] = useState(initialAddress);
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(initialCoords);
  const [query, setQuery] = useState(initialAddress);
  const [suggestions, setSuggestions] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [tempCoords, setTempCoords] = useState<{ lat: number; lng: number }>(initialCoords);
  const [coordsInput, setCoordsInput] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipNextSearchRef = useRef(false);

  const handleApplyGoogleCoords = () => {
    setShowSuggestions(false);
    const raw = coordsInput.trim();
    if (!raw) return;
    // Matches "23.0225, 72.5714" or Google Maps URLs containing @23.0225,72.5714 or q=23.0225,72.5714
    const match = raw.match(/(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (!match) {
      alert('માન્ય Google Maps લિંક અથવા Coordinates (દા.ત. 23.0225, 72.5714) દાખલ કરો');
      return;
    }
    const lat = parseFloat(match[1]);
    const lng = parseFloat(match[2]);
    if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      alert('અમાન્ય Coordinates');
      return;
    }
    const label = address || `Google Maps (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    setCoords({ lat, lng });
    setTempCoords({ lat, lng });
    if (!address) {
      skipNextSearchRef.current = true;
      setAddress(label);
      setQuery(label);
    }
    onLocationSelect(label, { lat, lng });
  };

  const debounceTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSuggestions(false);
    };
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Autocomplete via Nominatim (prioritized around Ahmedabad / Gujarat)
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    if (!query || query.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    if (debounceTimer.current) clearTimeout(debounceTimer.current);

    debounceTimer.current = setTimeout(async () => {
      setIsLoading(true);
      try {
        // Append Ahmedabad, Gujarat to query if not present for localized results
        const searchQuery = query.toLowerCase().includes('ahmedabad') || query.toLowerCase().includes('gujarat')
          ? query
          : `${query}, Ahmedabad, Gujarat`;

        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          searchQuery
        )}&countrycodes=in&viewbox=72.3,23.3,72.8,22.8&bounded=0&limit=6`;

        const res = await fetch(url, {
          headers: {
            'Accept-Language': 'gu,hi,en'
          }
        });
        const data = await res.json();
        setSuggestions(data || []);
        setShowSuggestions(true);
      } catch (err) {
        console.error('Geocoding error:', err);
      } finally {
        setIsLoading(false);
      }
    }, 350);

    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [query]);

  const handleSelectSuggestion = (item: SearchResult) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    const shortAddress = item.display_name.split(',').slice(0, 3).join(',').trim();

    skipNextSearchRef.current = true;
    setAddress(shortAddress);
    setQuery(shortAddress);
    setCoords({ lat, lng });
    setTempCoords({ lat, lng });
    setSuggestions([]);
    setShowSuggestions(false);
    onLocationSelect(shortAddress, { lat, lng });
  };

  const handleCurrentLocation = () => {
    setShowSuggestions(false);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setCoords({ lat, lng });
          setTempCoords({ lat, lng });

          // Reverse geocode to get name
          try {
            const res = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
            );
            const data = await res.json();
            const name = data.display_name?.split(',').slice(0, 3).join(',').trim() || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            skipNextSearchRef.current = true;
            setAddress(name);
            setQuery(name);
            onLocationSelect(name, { lat, lng });
          } catch {
            const fallback = `Ahmedabad Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
            skipNextSearchRef.current = true;
            setAddress(fallback);
            setQuery(fallback);
            onLocationSelect(fallback, { lat, lng });
          }
        },
        () => {
          alert('GPS permission not available. Please pick location from map.');
        }
      );
    }
  };

  const handleConfirmPin = async () => {
    setShowSuggestions(false);
    // Reverse geocode tempCoords
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${tempCoords.lat}&lon=${tempCoords.lng}`
      );
      const data = await res.json();
      const name = data.display_name?.split(',').slice(0, 3).join(',').trim() || `Pinned Location (${tempCoords.lat.toFixed(4)}, ${tempCoords.lng.toFixed(4)})`;
      skipNextSearchRef.current = true;
      setAddress(name);
      setQuery(name);
      setCoords(tempCoords);
      onLocationSelect(name, tempCoords);
    } catch {
      const fallback = `Pinned Location (${tempCoords.lat.toFixed(4)}, ${tempCoords.lng.toFixed(4)})`;
      skipNextSearchRef.current = true;
      setAddress(fallback);
      setQuery(fallback);
      setCoords(tempCoords);
      onLocationSelect(fallback, tempCoords);
    }
    setIsMapModalOpen(false);
  };

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <div className="relative">
        <MapPin className="absolute left-3.5 top-3.5 w-4 h-4 text-primary" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setAddress(e.target.value);
            onLocationSelect(e.target.value, coords);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setShowSuggestions(true);
          }}
          placeholder="e.g. Rajshree, Bopal, SG Highway..."
          className="w-full pl-10 pr-24 py-3 rounded-2xl bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white font-semibold text-primary outline-none text-sm transition-all"
        />

        {/* Action icons on right */}
        <div className="absolute right-2 top-2 flex items-center gap-1">
          {isLoading && <Loader2 className="w-4 h-4 text-gray-400 animate-spin mr-1" />}
          
          {/* Current GPS button */}
          <button
            type="button"
            onClick={handleCurrentLocation}
            title="Use My Current GPS Location"
            className="p-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 active:scale-95 transition-all"
          >
            <Navigation className="w-3.5 h-3.5 text-primary" />
          </button>

          {/* Drop Pin Map button */}
          <button
            type="button"
            onClick={() => {
              setTempCoords(coords);
              setIsMapModalOpen(true);
            }}
            title="Drop Pin on Map"
            className="px-2 py-1 rounded-xl bg-primary text-white text-xs font-bold flex items-center gap-1 active:scale-95 shadow-sm"
          >
            <Crosshair className="w-3 h-3 text-accent" />
            <span>Pin</span>
          </button>
        </div>
      </div>

      {/* Autocomplete Suggestions Dropdown */}
      <AnimatePresence>
        {showSuggestions && suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute left-0 right-0 top-full mt-1 bg-white rounded-2xl shadow-xl border border-gray-200 py-1.5 z-50 max-h-56 overflow-y-auto"
          >
            <div className="px-3 py-1 text-[10px] font-black uppercase text-gray-400 border-b border-gray-100">
              અમદાવાદ અને નજીકના વિસ્તારો (Nearby Locations)
            </div>
            {suggestions.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-primary/5 transition-colors border-b border-gray-50 last:border-none flex items-start gap-2.5 text-xs font-semibold text-primary"
              >
                <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                <span className="line-clamp-2 leading-relaxed">{item.display_name}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Direct Google Maps Link / Coordinates Input */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={coordsInput}
          onChange={(e) => setCoordsInput(e.target.value)}
          placeholder="Google Maps લિંક અથવા 23.0225, 72.5714 પેસ્ટ કરો"
          className="flex-1 px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-semibold text-primary outline-none focus:border-primary"
        />
        <button
          type="button"
          onClick={handleApplyGoogleCoords}
          className="px-3 py-2 rounded-xl bg-primary text-white text-xs font-bold shrink-0"
        >
          Apply Coords
        </button>
      </div>

      {/* Selected location feedback pill */}
      {address && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-xl border border-emerald-200">
          <Check className="w-3 h-3 text-emerald-600 shrink-0" />
          <span className="truncate">સ્થળ નક્કી થયું: {address} ({coords.lat.toFixed(4)}, {coords.lng.toFixed(4)})</span>
        </div>
      )}

      {/* Full-Screen Pin Drop Map Modal rendered in document.body portal so it's never clipped */}
      {isMapModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[120] flex flex-col bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          {/* Header */}
          <div className="p-4 bg-primary text-white flex items-center justify-between shadow-md">
            <div>
              <h3 className="font-heading font-bold text-base flex items-center gap-1.5">
                <Crosshair className="w-4 h-4 text-accent" />
                નકશા પર સાઇટનું ચોક્કસ સ્થાન પસંદ કરો
              </h3>
              <p className="text-xs text-white/80">નકશો ખસેડો અને નીચે આપેલ બટનથી Pin સેટ કરો</p>
            </div>
            <button
              onClick={() => setIsMapModalOpen(false)}
              className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Interactive Map with Center Pin */}
          <div className="flex-1 relative">
            <OpenStreetMap
              center={[tempCoords.lat, tempCoords.lng]}
              zoom={15}
              fullScreen
              onMapMove={(newCenter) => {
                setTempCoords({ lat: newCenter[0], lng: newCenter[1] });
              }}
            />

            {/* Target Crosshair / Pin fixed at center */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="relative -translate-y-6 flex flex-col items-center">
                <div className="w-10 h-10 rounded-full bg-primary/90 text-accent flex items-center justify-center shadow-2xl border-2 border-white ring-4 ring-primary/20">
                  <MapPin className="w-6 h-6 fill-accent text-primary" />
                </div>
                <div className="w-2.5 h-2.5 rounded-full bg-black/60 shadow-lg mt-1" />
              </div>
            </div>

            {/* Re-center button */}
            <button
              onClick={handleCurrentLocation}
              className="absolute right-4 bottom-24 bg-white p-3 rounded-full shadow-soft-lg z-20 text-primary border border-gray-100"
            >
              <Navigation className="w-5 h-5" />
            </button>
          </div>

          {/* Bottom Confirm Panel */}
          <div className="p-4 bg-white border-t border-gray-200 space-y-2">
            <p className="text-xs text-gray-500 font-semibold text-center">
              સ્થાન: {tempCoords.lat.toFixed(4)}, {tempCoords.lng.toFixed(4)}
            </p>
            <Button
              variant="primary"
              size="lg"
              onClick={handleConfirmPin}
              leftIcon={<Check className="w-5 h-5 text-accent" />}
            >
              આ સ્થાન પસંદ કરો (Confirm Pin)
            </Button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
