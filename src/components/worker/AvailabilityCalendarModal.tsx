import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, CheckCircle2, X, XCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { generateDateStrip } from '../../utils/dateUtils';
import { Button } from '../ui/Button';

interface AvailabilityCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AvailabilityCalendarModal: React.FC<AvailabilityCalendarModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { profile, language, updateProfile, showToast } = useAppStore();

  // Tomorrow + 3 more days = 4 days total (Today is excluded)
  const upcoming4Days = generateDateStrip(5, language).slice(1, 5);
  const availableDates = profile.availableDates || [];

  const toggleDate = (dateStr: string) => {
    const exists = availableDates.includes(dateStr);
    const nextDates = exists
      ? availableDates.filter((d) => d !== dateStr)
      : [...availableDates, dateStr];
    updateProfile({ availableDates: nextDates });
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 16 }}
          className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 z-10 border border-gray-100 space-y-4"
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-primary text-accent flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading text-lg font-extrabold text-primary">
                આગળના ૪ દિવસની ઉપલબ્ધતા (Availability)
              </h3>
              <p className="text-xs text-secondary font-semibold">
                આવતીકાલથી ૪ દિવસ માટે તારીખ પર ટેપ કરો (લાલ = વ્યસ્ત, લીલો = ઉપલબ્ધ)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            {upcoming4Days.map((day) => {
              const isAvailable = availableDates.includes(day.dateStr);
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() => toggleDate(day.dateStr)}
                  className={`p-4 rounded-2xl border-2 flex flex-col items-center gap-1.5 transition-all active:scale-95 ${
                    isAvailable
                      ? 'bg-emerald-500 border-emerald-600 text-white shadow-md'
                      : 'bg-red-50 border-red-400 text-red-900 hover:bg-red-100/70'
                  }`}
                >
                  <span className={`text-[11px] font-black uppercase ${isAvailable ? 'text-emerald-100' : 'text-red-600'}`}>
                    {day.isTomorrow ? 'આવતીકાલે (Tomorrow)' : day.dayOfWeek}
                  </span>
                  <span className="font-heading text-2xl font-black leading-none">
                    {day.dayNumber} {day.monthName}
                  </span>
                  <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold mt-1 px-2.5 py-0.5 rounded-full ${
                    isAvailable ? 'bg-white/20 text-white' : 'bg-red-200/70 text-red-900'
                  }`}>
                    {isAvailable ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ઉપલબ્ધ (Available)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5" />
                        <span>વ્યસ્ત (Unavailable)</span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => {
              showToast('✓ તમારી ૪ દિવસની ઉપલબ્ધતા સેવ થઈ ગઈ!', 'success');
              onClose();
            }}
          >
            સેવ કરો (Save Availability)
          </Button>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
