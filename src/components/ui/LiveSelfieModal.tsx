import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw } from 'lucide-react';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { compressSelfie100x100 } from '../../utils/imageCompress';

interface LiveSelfieModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptureComplete: (dataUrl: string) => Promise<void> | void;
  onError?: (message: string) => void;
}

export const LiveSelfieModal: React.FC<LiveSelfieModalProps> = ({
  isOpen,
  onClose,
  onCaptureComplete,
  onError
}) => {
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isSaving, setIsSaving] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async (targetFacing: 'user' | 'environment' = facingMode) => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        onError?.('લાઇવ કેમેરા ઉપલબ્ધ નથી — કૃપા કરીને કેમેરા પરવાનગી આપો.');
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: targetFacing, width: { ideal: 480 }, height: { ideal: 480 } }
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      onError?.('કેમેરા પરવાનગી જરૂરી છે — માત્ર લાઇવ સેલ્ફી જ માન્ય છે.');
    }
  }, [facingMode, onError]);

  useEffect(() => {
    if (isOpen) {
      setCapturedPhoto(null);
      void startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraActive]);

  const handleCapture = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      onError?.('કેમેરા લોડ થઈ રહ્યો છે, કૃપા કરીને એક સેકન્ડ રાહ જુઓ.');
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    const rawUrl = canvas.toDataURL('image/jpeg', 0.85);
    const { dataUrl } = await compressSelfie100x100(rawUrl, 100 * 1024);
    setCapturedPhoto(dataUrl);
    stopCamera();
  };

  const handleFlip = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    stopCamera();
    void startCamera(next);
  };

  const handleSave = async () => {
    if (!capturedPhoto || isSaving) return;
    setIsSaving(true);
    try {
      await onCaptureComplete(capturedPhoto);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="લાઇવ સેલ્ફી લો (Live Camera Only)"
    >
      <div className="space-y-4">
        <p className="text-xs font-semibold text-secondary text-center">
          માત્ર લાઇવ કેમેરાથી જ ફોટો લઈ શકાશે (ગેલેરી ફોટો માન્ય નથી).
        </p>
        <canvas ref={canvasRef} className="hidden" />
        <div className="relative mx-auto w-56 h-56 rounded-3xl overflow-hidden bg-gray-900 border-4 border-gray-200 flex items-center justify-center">
          {capturedPhoto ? (
            <img src={capturedPhoto} alt="Live Selfie" className="w-full h-full object-cover" />
          ) : cameraActive ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
            />
          ) : (
            <Camera className="w-12 h-12 text-gray-500" />
          )}
          {capturedPhoto && (
            <div className="absolute top-2.5 right-2.5 bg-emerald-600 text-white px-2.5 py-1 rounded-full text-[11px] font-extrabold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> OK
            </div>
          )}
        </div>

        {!capturedPhoto ? (
          <div className="flex items-center gap-2">
            {cameraActive ? (
              <>
                <button
                  type="button"
                  onClick={handleFlip}
                  className="p-3 rounded-2xl bg-gray-100 hover:bg-gray-200 text-primary"
                  title="Flip Camera"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={handleCapture}
                  className="flex-1"
                  leftIcon={<Camera className="w-5 h-5" />}
                >
                  ફોટો પાડો (Capture)
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={() => startCamera(facingMode)}
                className="w-full"
                leftIcon={<Camera className="w-5 h-5" />}
              >
                લાઇવ કેમેરા શરૂ કરો
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <Button
              type="button"
              variant="primary"
              size="lg"
              isLoading={isSaving}
              onClick={handleSave}
              className="w-full"
            >
              લાઇવ ફોટો સાચવો (Save Photo)
            </Button>
            <button
              type="button"
              onClick={() => {
                setCapturedPhoto(null);
                void startCamera(facingMode);
              }}
              className="w-full py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-primary"
            >
              ફરીથી ફોટો લો (Retake)
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
};
