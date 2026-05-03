
import { useRef, useState, useEffect } from 'react';
import { analyzeFoodImage } from '../src/services/api/geminiClient';
import { FoodItem } from '../types';

export const useCameraScanner = (onScanSuccess: (item: FoodItem) => void) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const startCamera = async () => {
      setIsCameraActive(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          console.error("Camera API not supported");
          setIsCameraActive(false);
          alert("Camera not supported on this device/browser.");
          return;
      }

      try {
          const stream = await navigator.mediaDevices.getUserMedia({ 
              video: { facingMode: 'environment' } 
          });
          if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.play().catch(e => console.error("Error playing video:", e));
          }
      } catch (err) {
          console.warn("Failed to get environment camera, retrying with default video...", err);
          try {
              const stream = await navigator.mediaDevices.getUserMedia({ video: true });
              if (videoRef.current) {
                  videoRef.current.srcObject = stream;
                  videoRef.current.play().catch(e => console.error("Error playing video:", e));
              }
          } catch (fallbackErr) {
               console.error("Error accessing camera:", fallbackErr);
               setIsCameraActive(false);
               alert("Could not access camera. Please check permissions.");
          }
      }
  };

  const stopCamera = () => {
      if (videoRef.current && videoRef.current.srcObject) {
          const stream = videoRef.current.srcObject as MediaStream;
          stream.getTracks().forEach(track => track.stop());
          videoRef.current.srcObject = null;
      }
      setIsCameraActive(false);
  };

  const captureImage = async () => {
      if (!videoRef.current || !canvasRef.current) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      const ctx = canvas.getContext('2d');
      if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const base64Image = canvas.toDataURL('image/jpeg', 0.8);
          
          stopCamera();
          setIsProcessing(true);
          
          try {
              const result = await analyzeFoodImage(base64Image);
              if (result) {
                  onScanSuccess(result);
              } else {
                  alert("Could not identify food. Please try again or search manually.");
              }
          } catch (e) {
              console.error(e);
              alert("Error processing image.");
          } finally {
              setIsProcessing(false);
          }
      }
  };

  useEffect(() => {
      return () => stopCamera();
  }, []);

  return {
      videoRef,
      canvasRef,
      isCameraActive,
      isProcessing,
      startCamera,
      stopCamera,
      captureImage
  };
};
