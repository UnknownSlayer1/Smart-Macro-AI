import React, { useEffect } from 'react';
import { FoodItem } from '../../types';
import { useCameraScanner } from '../../hooks/useCameraScanner';

interface FoodScannerProps {
  onScanSuccess: (food: FoodItem) => void;
  onCancel: () => void;
}

const FoodScanner: React.FC<FoodScannerProps> = ({ onScanSuccess, onCancel }) => {
  const {
    videoRef,
    canvasRef,
    isProcessing,
    startCamera,
    stopCamera,
    captureImage
  } = useCameraScanner(onScanSuccess);

  useEffect(() => {
    startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  return (
    <div className="flex-1 flex flex-col bg-black relative min-h-[400px]">
      <div className="flex-1 relative overflow-hidden flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        />
        <canvas ref={canvasRef} className="hidden" />
        <div className="absolute inset-0 border-[40px] border-black/50 flex flex-col items-center justify-center pointer-events-none">
          <div className="w-full h-full border-2 border-emerald-500 rounded-lg relative">
            <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-emerald-500 -mt-1 -ml-1"></div>
            <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-emerald-500 -mt-1 -mr-1"></div>
            <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-emerald-500 -mb-1 -ml-1"></div>
            <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-emerald-500 -mb-1 -mr-1"></div>
          </div>
          <p className="text-white font-medium text-sm mt-4 bg-black/60 px-3 py-1 rounded-full shadow-sm">
            Position Label or Food in Frame
          </p>
        </div>
      </div>

      <div className="p-6 bg-black flex justify-between items-center">
        <button
          onClick={onCancel}
          className="text-white p-2 rounded-full hover:bg-white/10 transition-colors"
        >
          Cancel
        </button>

        <button
          onClick={captureImage}
          className="w-16 h-16 rounded-full bg-white border-4 border-gray-300 flex items-center justify-center active:scale-95 transition-transform"
        >
          <div className="w-14 h-14 rounded-full border-2 border-black"></div>
        </button>

        <div className="w-10"></div>
      </div>

      {isProcessing && (
        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-50">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-emerald-500 border-t-transparent mb-4"></div>
          <p className="text-white font-bold">Analyzing Food...</p>
        </div>
      )}
    </div>
  );
};

export default FoodScanner;
