import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  QrCode, CheckCircle2, X, AlertCircle, Camera, 
  RefreshCw, Sparkles, KeyRound, ArrowRight
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Html5Qrcode } from 'html5-qrcode';
import { Job } from '../../types';
import { Button } from '../ui/Button';
import { useAppStore } from '../../store/useAppStore';

interface WorkerCheckInModalProps {
  job: Job | null;
  onClose: () => void;
}

export const WorkerCheckInModal: React.FC<WorkerCheckInModalProps> = ({ job, onClose }) => {
  const { t } = useTranslation();
  const { checkInJob, showToast } = useAppStore();

  const [scanMode, setScanMode] = useState<'camera' | 'manual'>('camera');
  const [manualToken, setManualToken] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedData, setScannedData] = useState<string | null>(null);

  const qrRegionId = 'html5qr-code-full-region';
  const scannerRef = useRef<Html5Qrcode | null>(null);

  if (!job) return null;

  useEffect(() => {
    if (scanMode !== 'camera' || scannedData) return;

    let isMounted = true;
    const scanner = new Html5Qrcode(qrRegionId);
    scannerRef.current = scanner;

    Html5Qrcode.getCameras()
      .then((cameras) => {
        if (!isMounted) return;
        if (cameras && cameras.length) {
          const cameraId = cameras[cameras.length - 1].id; // Prefer back/environment camera
          scanner.start(
            cameraId,
            {
              fps: 10,
              qrbox: { width: 220, height: 220 },
            },
            (decodedText) => {
              if (isMounted) {
                handleSuccessfulScan(decodedText);
              }
            },
            () => {
              // Ignore scan frame misses
            }
          ).catch((err) => {
            if (isMounted) setCameraError('કૅમેરા એક્સેસ થઈ શક્યો નહીં. મેન્યુઅલ કોડથી ચેક-ઇન કરો.');
          });
        } else {
          setCameraError('કોઈ કૅમેરા મળ્યો નથી. મેન્યુઅલ કોડ દાખલ કરો.');
        }
      })
      .catch(() => {
        if (isMounted) setCameraError('કૅમેરા મંજૂરી આપો અથવા મેન્યુઅલ કોડ વાપરો.');
      });

    return () => {
      isMounted = false;
      if (scanner.isScanning) {
        scanner.stop().catch(() => {}).finally(() => scanner.clear());
      }
    };
  }, [scanMode, scannedData]);

  const handleSuccessfulScan = (token: string) => {
    // Stop scanner
    if (scannerRef.current?.isScanning) {
      scannerRef.current.stop().catch(() => {});
    }

    setScannedData(token);
    verifyAndCompleteCheckIn(token);
  };

  const verifyAndCompleteCheckIn = (tokenInput: string) => {
    setIsSubmitting(true);

    let parsedToken = tokenInput.trim();
    try {
      const obj = JSON.parse(tokenInput);
      if (obj.lemon_attendance_token) parsedToken = obj.lemon_attendance_token;
      if (obj.jobId && obj.jobId !== job.id) {
        showToast('આ QR કોડ આ જોબ માટેનો નથી!', 'error');
        setIsSubmitting(false);
        setScannedData(null);
        return;
      }
    } catch {
      // plain text token
    }

    setTimeout(() => {
      checkInJob(
        job.id,
        parsedToken,
        { lat: job.mapCoords.lat, lng: job.mapCoords.lng }
      );
      setIsSubmitting(false);
      showToast('✓ સાઇટ હાજરી સફળતાપૂર્વક નોંધાઈ ગઈ છે!', 'success');
      onClose();
    }, 600);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim()) {
      showToast('કૃપા કરીને એમ્પ્લોયરનો Attendance Token દાખલ કરો', 'error');
      return;
    }
    verifyAndCompleteCheckIn(manualToken);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, y: 80 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 80 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="relative w-full max-w-md bg-card rounded-t-4xl sm:rounded-3xl shadow-soft-lg border border-gray-100 p-6 z-10 font-body max-h-[90vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <span className="text-2xl">📲</span>
              <div>
                <h3 className="text-lg font-bold text-primary font-heading leading-tight">
                  સાઇટ QR હાજરી સ્કેન કરો
                </h3>
                <p className="text-xs text-secondary font-medium">
                  {job.company} • {job.title}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:text-primary active:bg-gray-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="py-4 space-y-4">
            {/* Instruction Banner */}
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 font-semibold flex items-start gap-2.5">
              <QrCode className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                સાઇટ પર પહોંચીને તમારા શેઠ / ઠેકેદાર (Job Poster) નો <strong>હાજરી QR કોડ સ્કેન કરો</strong> જેથી તમારી આજની હાજરી કાયદેસર નોંધાઈ જાય.
              </span>
            </div>

            {/* Toggle Mode: Camera Scanner vs Manual Token */}
            <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-2xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setScanMode('camera')}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  scanMode === 'camera' ? 'bg-white text-primary shadow-sm' : 'text-gray-500'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>QR સ્કેનર</span>
              </button>
              <button
                type="button"
                onClick={() => setScanMode('manual')}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  scanMode === 'manual' ? 'bg-white text-primary shadow-sm' : 'text-gray-500'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>કોડ દાખલ કરો</span>
              </button>
            </div>

            {/* Scanner Mode */}
            {scanMode === 'camera' ? (
              <div className="space-y-3">
                <div className="bg-black rounded-3xl overflow-hidden relative aspect-square flex items-center justify-center">
                  <div id={qrRegionId} className="w-full h-full" />
                  
                  {cameraError && (
                    <div className="absolute inset-0 bg-gray-900 p-6 flex flex-col items-center justify-center text-center text-white space-y-3">
                      <AlertCircle className="w-10 h-10 text-amber-400" />
                      <p className="text-xs font-medium text-gray-300">{cameraError}</p>
                      <Button
                        variant="secondary"
                        size="md"
                        onClick={() => setScanMode('manual')}
                        className="text-xs"
                      >
                        મેન્યુઅલ કોડ વાપરો
                      </Button>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-gray-400 text-center font-medium">
                  એમ્પ્લોયરના ફોનમાં દેખાતો QR કોડ આ ચોરસમાં લાવો
                </p>
              </div>
            ) : (
              /* Manual Token Mode */
              <form onSubmit={handleManualSubmit} className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5 block">
                    Attendance Token Code
                  </label>
                  <input
                    type="text"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="e.g. LEMON-ATTEND-job-101"
                    className="w-full px-4 py-3 bg-gray-50 border-2 border-gray-200 focus:border-primary rounded-2xl text-sm font-mono font-bold text-primary outline-none"
                    autoFocus
                  />
                  <p className="text-[11px] text-gray-400 mt-1">
                    જો કૅમેરા કામ ન કરે, તો શેઠ પાસેથી તેમનો Token Code પૂછીને અહીં દાખલ કરો.
                  </p>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  type="submit"
                  isLoading={isSubmitting}
                  rightIcon={<ArrowRight className="w-5 h-5 text-accent" />}
                >
                  હાજરી પુષ્ટિ કરો (Confirm Attendance)
                </Button>
              </form>
            )}

            {/* Quick Demo Bypass for testing */}
            <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[10px] text-gray-400 font-medium">ટેસ્ટિંગ માટે ઝડપી બટન:</span>
              <button
                type="button"
                onClick={() => verifyAndCompleteCheckIn(job.attendanceQrCode || `LEMON-ATTEND-${job.id}`)}
                className="text-xs font-bold text-primary underline"
              >
                સાઇટ હાજરી ઓટો-કન્ફર્મ કરો
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
