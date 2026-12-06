import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Download, ArrowRight, X, AlertCircle, ShieldCheck } from 'lucide-react';
import { RemoteVersionInfo, CURRENT_APP_VERSION } from '../../services/appUpdateService';
import { Button } from './Button';

interface AppUpdateModalProps {
  isOpen: boolean;
  updateInfo: RemoteVersionInfo | null;
  onClose: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  isOpen,
  updateInfo,
  onClose,
}) => {
  if (!isOpen || !updateInfo) return null;

  const handleDownloadUpdate = () => {
    const fallbackUrl = typeof window !== 'undefined'
      ? new URL('Digital-Labour-Naka.apk', new URL('.', window.location.href.split('#')[0].split('?')[0])).href
      : './Digital-Labour-Naka.apk';
    const downloadUrl = updateInfo.apkUrl || fallbackUrl;
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = 'Digital-Labour-Naka.apk';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={!updateInfo.mandatory ? onClose : undefined}
          className="fixed inset-0 bg-black/80 backdrop-blur-xs"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 20 }}
          className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 z-10 border border-gray-100 overflow-hidden"
        >
          {/* Decorative background glow */}
          <div className="absolute -top-16 -right-16 w-36 h-36 bg-accent/20 rounded-full blur-2xl pointer-events-none" />

          {/* Close button if not mandatory */}
          {!updateInfo.mandatory && (
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Icon and Header */}
          <div className="flex flex-col items-center text-center space-y-3 pt-2">
            <div className="w-14 h-14 rounded-2xl overflow-hidden shadow-lg relative">
              <img src="./logo.jpg" alt="Digital Labour Naka" className="w-full h-full object-cover" />
              <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-accent flex items-center justify-center text-[10px] font-black text-primary border-2 border-white">
                <Sparkles className="w-3 h-3 text-primary" />
              </div>
            </div>

            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/30 text-primary text-[11px] font-black mb-1">
                <span>નવું વર્ઝન v{updateInfo.version}</span>
                <span className="text-gray-400 font-normal">|</span>
                <span className="text-gray-500 font-semibold">ચાલુ: v{CURRENT_APP_VERSION}</span>
              </div>
              <h3 className="font-heading text-lg font-extrabold text-primary">
                {updateInfo.titleGu || updateInfo.title || 'નવું અપડેટ ઉપલબ્ધ છે!'}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                New version available with improvements & features
              </p>
            </div>
          </div>

          {/* Restart Notice (No release description shown) */}
          <div className="my-4 p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1 text-center">
            <p className="font-extrabold text-primary flex items-center justify-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>અપડેટ કર્યા પછી એપ ફરીથી શરૂ કરો</span>
            </p>
            <p className="text-[11px] font-semibold text-amber-800">
              Please restart the application after updating.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <Button
              variant="primary"
              size="lg"
              className="w-full shadow-md"
              onClick={handleDownloadUpdate}
              leftIcon={<Download className="w-4 h-4 text-accent" />}
            >
              હમણાં જ અપડેટ કરો (Update App)
            </Button>

            {!updateInfo.mandatory && (
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 text-xs font-bold text-gray-500 hover:text-gray-700 transition-colors"
              >
                પછીથી અપડેટ કરો (Later)
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
