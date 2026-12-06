import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, X, KeyRound, ArrowRight } from 'lucide-react';
import { Job } from '../../types';
import { Button } from '../ui/Button';
import { useAppStore } from '../../store/useAppStore';

interface WorkerCheckInModalProps {
  job: Job | null;
  onClose: () => void;
}

export const WorkerCheckInModal: React.FC<WorkerCheckInModalProps> = ({ job, onClose }) => {
  const { checkInJob, showToast } = useAppStore();
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!job) return null;

  const expectedCode = (job.attendanceQrCode || '').trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim();
    if (cleanCode.length !== 6) {
      showToast('કૃપા કરીને ૬ અંકનો હાજરી કોડ દાખલ કરો', 'error');
      return;
    }

    if (expectedCode && cleanCode !== expectedCode) {
      showToast('ખોટો હાજરી કોડ! કોન્ટ્રાક્ટર પાસેથી સાચો ૬ અંકનો કોડ મેળવો.', 'error');
      return;
    }

    setIsSubmitting(true);
    setTimeout(() => {
      checkInJob(job.id, cleanCode, {
        lat: job.mapCoords.lat,
        lng: job.mapCoords.lng
      });
      setIsSubmitting(false);
      setCode('');
      showToast('✓ સાઇટ હાજરી સફળતાપૂર્વક નોંધાઈ ગઈ છે!', 'success');
      onClose();
    }, 300);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
      />

      <motion.div
        initial={{ opacity: 0, y: 50 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-md bg-white rounded-t-4xl sm:rounded-3xl shadow-2xl p-6 z-10 border border-gray-100 space-y-5"
      >
        <div className="flex items-start justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-primary text-accent flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-heading text-lg font-bold text-primary">
                સાઇટ હાજરી કોડ (Attendance Check-In)
              </h3>
              <p className="text-xs text-secondary truncate max-w-[230px]">{job.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:text-primary"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs font-semibold text-amber-900">
            સાઇટ પર પહોંચ્યા પછી કોન્ટ્રાક્ટર/શેઠ પાસેથી <strong>૬ અંકનો હાજરી કોડ</strong> મેળવી નીચે દાખલ કરો.
          </div>

          <input
            type="tel"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="● ● ● ● ● ●"
            className="w-full text-center py-4 rounded-2xl bg-gray-50 border-2 border-primary text-3xl font-heading tracking-[0.45em] text-primary focus:bg-white focus:outline-none"
            autoFocus
          />

          <Button
            variant="primary"
            size="xl"
            type="submit"
            isLoading={isSubmitting}
            className="w-full"
            rightIcon={<ArrowRight className="w-5 h-5 text-accent" />}
          >
            <CheckCircle2 className="w-5 h-5 mr-1.5" />
            હાજરી નોંધાવો (Verify Check-In)
          </Button>
        </form>
      </motion.div>
    </div>
  );
};
