import React, { useState, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { 
  QrCode, Share2, AlertTriangle, ShieldCheck, Copy, 
  CheckCircle2, X, Download, Users, Clock, Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Job } from '../../types';
import { Button } from '../ui/Button';
import { useAppStore } from '../../store/useAppStore';

interface JobAttendanceQrModalProps {
  job: Job | null;
  isOpen: boolean;
  onClose: () => void;
}

export const JobAttendanceQrModal: React.FC<JobAttendanceQrModalProps> = ({
  job,
  isOpen,
  onClose,
}) => {
  const { showToast } = useAppStore();
  const [copied, setCopied] = useState(false);
  const qrRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !job) return null;

  const attendanceCode = job.attendanceQrCode || '482910';

  // The secret QR attendance code payload for this specific job
  const attendancePayload = JSON.stringify({
    lemon_attendance_token: attendanceCode,
    jobId: job.id,
    jobTitle: job.title,
    company: job.company,
    date: job.date
  });

  const handleCopyCode = () => {
    const token = job.attendanceQrCode || `LEMON-ATTEND-${job.id}`;
    navigator.clipboard?.writeText(token);
    setCopied(true);
    showToast(`Attendance Token Copied: ${token}`, 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    const token = job.attendanceQrCode || `LEMON-ATTEND-${job.id}`;
    const shareText = `Digital Labour Chowk સાઇટ હાજરી QR Token:\nજોબ: ${job.title}\nકંપની: ${job.company}\nતારીખ: ${job.date}\nToken: ${token}\n(માત્ર જ્યારે શ્રમિક સાઇટ પર હાજર હોય ત્યારે જ સ્કેન કરાવો!)`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Digital Labour Chowk Attendance QR - ${job.title}`,
          text: shareText,
        });
        showToast('સફળતાપૂર્વક શેર કર્યું!', 'success');
      } catch (err) {
        // Ignored or cancelled
      }
    } else {
      handleCopyCode();
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        />

        {/* Modal Sheet */}
        <motion.div
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 60 }}
          className="relative w-full max-w-md bg-white rounded-t-4xl sm:rounded-3xl shadow-2xl p-6 z-10 border border-gray-100 max-h-[90vh] overflow-y-auto"
        >
          {/* Header */}
          <div className="flex items-start justify-between pb-3 border-b border-gray-100">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-primary text-accent flex items-center justify-center font-bold">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-heading text-lg font-bold text-primary">
                  સાઇટ હાજરી QR કોડ
                </h3>
                <p className="text-xs text-secondary truncate max-w-[240px]">
                  {job.title}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:text-primary active:bg-gray-200"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="py-4 space-y-4">
            {/* STRICT CONFIDENTIAL WARNING BANNER */}
            <div className="p-3.5 bg-red-50 border-2 border-red-300 rounded-2xl flex items-start gap-3 text-red-900 shadow-2xs">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5 animate-bounce" />
              <div className="text-xs space-y-1">
                <p className="font-extrabold uppercase tracking-wide text-red-700">
                  ⚠️ અતિ મહત્વની ગોપનીય ચેતવણી (CONFIDENTIAL)
                </p>
                <p className="font-semibold leading-relaxed">
                  આ QR કોડ <strong>માત્ર ત્યારે જ શ્રમિકને બતાવો/શેર કરો જ્યારે શ્રમિક સાઇટ પર શારીરિક રીતે હાજર હોય</strong>. અગાઉથી અથવા દૂર બેઠેલા શ્રમિક સાથે QR શેર કરશો નહીં. આ QR સ્કેન થતા જ શ્રમિકની હાજરી કાયદેસર નોંધાઈ જશે!
                </p>
              </div>
            </div>

            {/* 6-Digit Site Attendance Code Card */}
            <div className="bg-gray-900 text-white rounded-3xl p-4 text-center space-y-1.5 shadow-md">
              <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 block">
                ૬ અંકનો હાજરી કોડ (6-Digit Attendance Code)
              </span>
              <div className="font-heading text-4xl font-black tracking-[0.35em] text-accent">
                {attendanceCode}
              </div>
              <p className="text-[11px] text-gray-300 font-medium">
                સાઇટ પર હાજર શ્રમિકોને આ ૬ અંકનો કોડ આપો જેથી તેઓ હાજરી નોંધી શકે.
              </p>
            </div>

            {/* QR Code Canvas Card */}
            <div
              ref={qrRef}
              className="bg-gray-50 border-2 border-dashed border-gray-300 rounded-3xl p-6 flex flex-col items-center justify-center shadow-inner relative"
            >
              <div className="bg-white p-4 rounded-2xl shadow-md border border-gray-200">
                <QRCodeSVG
                  value={attendancePayload}
                  size={200}
                  level="H"
                  includeMargin={true}
                />
              </div>

              <div className="mt-3 text-center">
                <p className="font-heading text-sm font-bold text-primary">
                  {job.company}
                </p>
                <p className="text-[11px] text-gray-500 font-mono mt-0.5">
                  ID: {job.id} • {job.date}
                </p>
              </div>
            </div>

            {/* QR Actions: Share & Copy */}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="md"
                onClick={handleCopyCode}
                leftIcon={copied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                className="text-xs"
              >
                {copied ? 'Copied!' : 'Token કોપી કરો'}
              </Button>

              <Button
                variant="primary"
                size="md"
                onClick={handleShare}
                leftIcon={<Share2 className="w-4 h-4 text-accent" />}
                className="text-xs"
              >
                QR શેર કરો (Share)
              </Button>
            </div>

            {/* Job quota reminder */}
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex items-center justify-between text-xs text-blue-900 font-bold">
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-blue-600" />
                જરૂરી શ્રમિકો: {job.workersRequired}
              </span>
              <span className="bg-blue-200/60 px-2.5 py-0.5 rounded-full text-blue-900">
                હાજર: {job.assignedWorkers.filter(w => w.status === 'checked_in').length} / {job.workersRequired}
              </span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
