import React, { useState, useEffect, useMemo, useContext } from 'react';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { PotholeReport, SeverityLevel, HazardType } from '../../types/pothole';
import { classifyJurisdiction } from '../../services/jurisdictionClassifier';
import { reverseGeocode } from '../../services/reverseGeocoding';
import { generateMapSnapshot } from '../../services/mapSnapshotService';
import { compressImageFile } from '../../utils/imageCompressor';
import { CLUSTER_DISTANCE_MILES, milesBetween } from '../../services/distanceCalculator';
import { isOpenStatus } from '../../domain/status';
import { ReportsContext } from '../../context/ReportsContext';
import { validatePotholeReport } from '../../services/reportValidator';
import { StatusBadge } from '../kit/StatusBadge';
import { PermissionRationaleModal } from '../common/PermissionRationaleModal';
import { 
  X, 
  MapPin, 
  Activity, 
  CheckCircle2, 
  Mail, 
  AlertTriangle, 
  RefreshCw, 
  Camera, 
  Building2, 
  GraduationCap 
} from 'lucide-react';

interface PotholeReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitReport: (newReport: Omit<PotholeReport, 'id' | 'verificationsCount' | 'userConfirmed' | 'reportedAt' | 'lastVerifiedAt' | 'priority' | 'priorityScore' | 'timeline'>) => void;
  initialTelemetry?: {
    sensorDetected: boolean;
    bumpIntensity: number;
    severity?: SeverityLevel;
  };
  initialCoords?: {
    lat: number;
    lng: number;
    address?: string;
  };
  existingReports?: PotholeReport[];
  onConfirmExistingReport?: (reportId: string, customMessage?: string) => Promise<void> | void;
}

// Controller to keep mini map centered when GPS coordinates change
const ReportMapUpdater: React.FC<{ center: [number, number] }> = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
      map.setView(center, 16, { animate: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [center, map]);
  return null;
};

// Allow clicking on map to fine-tune the exact shock / hazard pin
const MapClickToReposition: React.FC<{ onPositionChange: (lat: number, lng: number) => void }> = ({ onPositionChange }) => {
  useMapEvents({
    click(e) {
      onPositionChange(e.latlng.lat, e.latlng.lng);
    }
  });
  return null;
};

// Shock Pin Marker for Report Modal matching map pin colors, symbols, and pulsing behavior
const createReportMarkerIcon = (severity: SeverityLevel) => {
  const isCritical = severity === 'critical';
  const isSevere = severity === 'severe';
  const isModerate = severity === 'moderate';

  // Differentiate severe (dark orange #ea580c) vs critical (deeper dark orange #9a3412), both with white triangle
  const color = isCritical 
    ? '#9a3412' 
    : isSevere 
    ? '#ea580c' 
    : isModerate 
    ? '#d97706' 
    : '#0284c7';

  const symbol = (isCritical || isSevere) ? '▲' : isModerate ? '◆' : '●';
  // Pulsing halo matches map: ONLY active for severe or critical! Minor and moderate do not pulse.
  const shouldPulse = isCritical || isSevere;

  const pulseHtml = shouldPulse ? `
    <span style="position: absolute; width: 34px; height: 34px; border-radius: 50%; background: ${color}44; animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
  ` : '';

  return L.divIcon({
    className: 'custom-report-pin',
    html: `
      <div style="position: relative; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;">
        ${pulseHtml}
        <div style="
          width: 28px; 
          height: 28px; 
          background: ${color}; 
          border: 2.5px solid #ffffff; 
          border-radius: 50%; 
          box-shadow: 0 4px 10px rgba(0,0,0,0.6); 
          display: flex; 
          align-items: center; 
          justify-content: center; 
          color: #ffffff; 
          font-weight: 900; 
          font-size: 13px;
          position: relative;
          z-index: 2;
          user-select: none;
        ">
          ${symbol}
        </div>
        <div style="
          position: absolute; 
          bottom: -3px; 
          width: 0; 
          height: 0; 
          border-left: 5px solid transparent; 
          border-right: 5px solid transparent; 
          border-top: 6px solid #ffffff;
          z-index: 1;
        "></div>
      </div>
    `,
    iconSize: [34, 37],
    iconAnchor: [17, 37]
  });
};

function formatReportAge(isoDateString?: string): string {
  if (!isoDateString) return 'recently';
  const time = new Date(isoDateString).getTime();
  if (isNaN(time)) return 'recently';
  const diffMs = Date.now() - time;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return '1d ago';
  return `${diffDays}d ago`;
}

export const PotholeReportModal: React.FC<PotholeReportModalProps> = (props) =>
  props.isOpen ? <PotholeReportDialogBody {...props} /> : null;

const PotholeReportDialogBody: React.FC<PotholeReportModalProps> = ({
  onClose,
  onSubmitReport,
  initialTelemetry,
  initialCoords,
  existingReports,
  onConfirmExistingReport
}) => {
  const reportsContext = useContext(ReportsContext);
  const reportsList = existingReports || reportsContext?.potholes || [];
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [address, setAddress] = useState(initialCoords?.address || 'Locating nearest street address...');
  const [roadName, setRoadName] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('Lawrenceville');
  const [latitude, setLatitude] = useState(initialCoords?.lat || 33.9798);
  const [longitude, setLongitude] = useState(initialCoords?.lng || -84.0017);
  const [severity, setSeverity] = useState<SeverityLevel>(initialTelemetry?.severity || (initialTelemetry?.sensorDetected ? 'critical' : 'moderate'));
  const [hazardType, setHazardType] = useState<HazardType>('POTHOLE');
  const [estimatedDepthInches] = useState(3.5);
  const [estimatedWidthInches] = useState(18);
  const [surfaceType] = useState<'Asphalt' | 'Concrete' | 'Composite'>('Asphalt');
  const [damageRisk, setDamageRisk] = useState<PotholeReport['damageRisk']>('Tire / Rim Damage');
  const [description, setDescription] = useState(
    initialTelemetry?.sensorDetected
      ? `[Auto-Sensor Triggered] Hardware shock spike of ${initialTelemetry.bumpIntensity}G captured while driving.`
      : ''
  );
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isResolvingAddress, setIsResolvingAddress] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dynamic duplicate detection: find open reports within CLUSTER_DISTANCE_MILES (~115 ft)
  const nearbyDuplicates = useMemo(() => {
    if (!reportsList || reportsList.length === 0) return [];
    return reportsList.filter(report => {
      if (!isOpenStatus(report.status)) return false;
      const dist = milesBetween(
        { lat: latitude, lng: longitude },
        { lat: report.latitude, lng: report.longitude }
      );
      return dist <= CLUSTER_DISTANCE_MILES;
    });
  }, [reportsList, latitude, longitude]);

  const handleConfirmInstead = async (duplicateId: string) => {
    setConfirmingId(duplicateId);
    try {
      const confirmMessage = 'Confirmed via duplicate check (+1) instead of filing a new report.';
      if (onConfirmExistingReport) {
        await onConfirmExistingReport(duplicateId, confirmMessage);
      } else if (reportsContext) {
        await reportsContext.confirmReport(duplicateId, undefined, confirmMessage);
      }
      onClose();
    } catch (err) {
      console.error('Failed to confirm existing duplicate:', err);
    } finally {
      setConfirmingId(null);
    }
  };

  const [showLocationRationale, setShowLocationRationale] = useState(false);
  const [showCameraRationale, setShowCameraRationale] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Dynamic jurisdiction classification
  const classification = classifyJurisdiction(latitude, longitude, `${roadName} ${address}`);
  const assignedAuth = classification.authority;

  // Auto-populate nearest closest address on open without triggering GPS prompt
  useEffect(() => {
    if (initialCoords?.lat && initialCoords?.lng) {
      setIsResolvingAddress(true);
      reverseGeocode(initialCoords.lat, initialCoords.lng).then(geo => {
        setAddress(geo.address);
        setRoadName(geo.road);
        setCity(geo.city);
        setIsResolvingAddress(false);
      });
    } else {
      setIsResolvingAddress(true);
      reverseGeocode(latitude, longitude).then(geo => {
        setAddress(geo.address);
        setRoadName(geo.road);
        setCity(geo.city);
        setIsResolvingAddress(false);
      });
    }
  }, []);

  // Handle Photo Capture / Upload
  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoError(null);
      try {
        const compressedDataUrl = await compressImageFile(file);
        setPhotoPreview(compressedDataUrl);
      } catch (err: any) {
        console.error('Failed to compress image:', err);
        setPhotoError(err.message || 'Failed to process image. Please try another file.');
      }
    }
  };

  // Manual trigger to re-pinpoint via GPS if desired (shows rationale prompt first)
  const handleRefreshLocation = () => {
    setShowLocationRationale(true);
  };

  const executeRefreshLocation = () => {
    setShowLocationRationale(false);
    if ('geolocation' in navigator) {
      setIsResolvingAddress(true);
      navigator.geolocation.getCurrentPosition(
        async pos => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setLatitude(lat);
          setLongitude(lng);
          const geo = await reverseGeocode(lat, lng);
          if (geo && geo.address) {
            setAddress(geo.address);
            setRoadName(geo.road);
            setCity(geo.city);
          }
          setIsResolvingAddress(false);
        },
        () => {
          setIsResolvingAddress(false);
          console.warn('Could not update GPS location.');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 }
      );
    }
  };

  const handleLaunchCameraClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowCameraRationale(true);
  };

  const executeLaunchCamera = () => {
    setShowCameraRationale(false);
    fileInputRef.current?.click();
  };

  // Re-position when user clicks on the mini map
  const handleMapPinMove = async (newLat: number, newLng: number) => {
    setLatitude(newLat);
    setLongitude(newLng);
    setIsResolvingAddress(true);
    const geo = await reverseGeocode(newLat, newLng);
    if (geo && geo.address) {
      setAddress(geo.address);
      setRoadName(geo.road);
      setCity(geo.city);
    }
    setIsResolvingAddress(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);

    let finalImageUrl = photoPreview || undefined;
    if (!finalImageUrl) {
      try {
        finalImageUrl = await generateMapSnapshot(latitude, longitude, {
          severity,
          roadName: roadName || address.split(',')[0],
          landmark
        });
      } catch (err) {
        console.warn('Failed to capture map snapshot:', err);
      }
    }

    const finalTitle = title.trim() || `Road Hazard on ${roadName || address.split(',')[0] || 'Corridor'}`;

    const reportData = {
      title: finalTitle,
      address: address || 'Lawrenceville, GA',
      roadName: roadName || 'Local Roadway',
      city: city || 'Lawrenceville',
      jurisdiction: assignedAuth.name,
      authorityId: assignedAuth.id,
      authorityName: assignedAuth.name,
      authorityEmail: assignedAuth.contactEmail,
      latitude,
      longitude,
      severity,
      hazardType,
      status: 'reported' as const,
      estimatedDepthInches,
      estimatedWidthInches,
      surfaceType,
      damageRisk,
      detectedBy: (initialTelemetry?.sensorDetected ? 'Vehicle Accelerometer Telemetry' : 'User Mobile Report') as PotholeReport['detectedBy'],
      sensorDetected: initialTelemetry?.sensorDetected || false,
      bumpIntensity: initialTelemetry?.bumpIntensity || 0,
      description: description || `Reported ${severity} hazard on ${address}.`,
      landmark,
      reporterName: reporterName || 'Anonymous Reporter',
      reporterEmail,
      imageUrl: finalImageUrl,
      source: (initialTelemetry?.sensorDetected ? 'sensor' : 'user') as 'sensor' | 'user'
    };

    const validation = validatePotholeReport(reportData);
    if (!validation.isValid) {
      setValidationErrors(validation.errors);
      setIsSubmitting(false);
      return;
    }
    setValidationErrors([]);

    onSubmitReport(reportData);

    setIsSubmitting(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-start sm:items-center justify-center p-3 pt-14 sm:pt-6 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-4 sm:p-5 shadow-2xl relative my-auto animate-in fade-in zoom-in-95 text-xs max-h-[90vh] flex flex-col">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 mb-3 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white flex items-center justify-center shadow-md">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold text-white">Report Road Hazard</h2>
                {initialTelemetry?.sensorDetected && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-950 text-rose-300 border border-rose-800 flex items-center gap-1 animate-pulse">
                    <Activity className="w-2.5 h-2.5" />
                    <span>{initialTelemetry.bumpIntensity}G Shock</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Official Incident Intake • Dispatched directly to municipal routing
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose} 
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto pr-1">
          
          {/* Map Location Centralized around Detected Shock / GPS */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-300 font-semibold mb-1">
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3 text-teal-400" />
                <span>Shock Location Center</span>
              </span>
              <span className="text-[10px] text-slate-400 font-normal">
                Tap map to adjust pin
              </span>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-slate-700/80 shadow-md bg-slate-950">
              <div className="h-36 sm:h-40 w-full">
                <MapContainer
                  center={[latitude, longitude]}
                  zoom={16}
                  scrollWheelZoom={false}
                  dragging={true}
                  touchZoom={true}
                  className="h-full w-full z-0"
                >
                  <TileLayer
                    attribution='&copy; OpenStreetMap'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <ReportMapUpdater center={[latitude, longitude]} />
                  <MapClickToReposition onPositionChange={handleMapPinMove} />
                  <Marker
                    position={[latitude, longitude]}
                    icon={createReportMarkerIcon(severity)}
                  />
                </MapContainer>
              </div>

              {/* Coordinates Pill */}
              <div className="absolute top-2 left-2 z-[1000] bg-slate-900/90 backdrop-blur px-2 py-0.5 rounded border border-slate-700 text-[10px] font-mono text-slate-200 shadow">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block mr-1 animate-pulse"></span>
                <span>{latitude.toFixed(5)}, {longitude.toFixed(5)}</span>
              </div>
            </div>
          </div>

          {/* Nearby Duplicate Reports Alert */}
          {nearbyDuplicates.length > 0 && (
            <div className="bg-amber-950/40 border border-amber-800/80 rounded-2xl p-3.5 space-y-2.5 animate-in fade-in">
              <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Already reported nearby ({nearbyDuplicates.length} open hazard{nearbyDuplicates.length > 1 ? 's' : ''})</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                A hazard has already been reported within 115 ft of this location. To help crews prioritize faster, you can add your confirmation instead of creating a duplicate ticket.
              </p>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {nearbyDuplicates.map((dup) => (
                  <div
                    key={dup.id}
                    className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-xs truncate max-w-[180px]">
                          {dup.title || dup.roadName}
                        </span>
                        <StatusBadge status={dup.status} size="sm" />
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400">
                        <span className="font-mono text-emerald-400 font-semibold">
                          {dup.verificationsCount || 0} confirmation{(dup.verificationsCount || 0) === 1 ? '' : 's'}
                        </span>
                        <span>&bull;</span>
                        <span>{formatReportAge(dup.reportedAt)}</span>
                        {dup.trackingCode && (
                          <>
                            <span>&bull;</span>
                            <span className="font-mono text-slate-300">{dup.trackingCode}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConfirmInstead(dup.id)}
                      disabled={confirmingId === dup.id}
                      className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-lg text-xs transition shadow flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{confirmingId === dup.id ? 'Confirming...' : 'Confirm this one instead'}</span>
                    </button>
                  </div>
                ))}
              </div>

              <div className="text-[10px] text-slate-400 italic pt-1 border-t border-amber-900/40">
                Or continue filling out the details below if you are reporting a different pothole.
              </div>
            </div>
          )}

          {/* Photo Evidence (Mobile Camera Shutter / Upload) */}
          <div>
            <label className="block text-slate-300 font-bold uppercase tracking-wider text-[11px] mb-1">
              Photo Evidence (Camera / Upload or Map Snapshot)
            </label>
            <div className="border-2 border-dashed border-slate-700 hover:border-emerald-500 rounded-xl p-2.5 bg-slate-950/60 transition text-center relative group">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handlePhotoChange}
                className="hidden"
                id="camera-photo-input"
              />
              
              {!photoPreview ? (
                <button
                  type="button"
                  onClick={handleLaunchCameraClick}
                  className="w-full cursor-pointer py-2 block text-center bg-transparent border-0"
                >
                  <Camera className="w-6 h-6 mx-auto text-slate-400 group-hover:text-emerald-400 transition" />
                  <span className="text-xs font-semibold text-slate-200 block mt-1">
                    Tap to Launch Camera or Upload Image (Optional)
                  </span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    JPG, PNG, WebP up to 150KB. If omitted, verified OpenStreetMap incident snapshot will be attached
                  </span>
                </button>
              ) : (
                <div className="relative">
                  <img
                    src={photoPreview}
                    alt="Captured Pothole"
                    className="w-full h-28 object-cover rounded-lg border border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoPreview(null);
                      setPhotoError(null);
                    }}
                    className="absolute top-2 right-2 bg-red-600 hover:bg-red-500 text-white p-1 rounded-full text-xs shadow"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            {photoError && (
              <p className="text-rose-400 text-[11px] mt-1 flex items-center gap-1 font-medium">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{photoError}</span>
              </p>
            )}
          </div>

          {/* Street Address (Auto-Populated with Closest Specific Address) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 font-semibold text-[11px] flex items-center gap-1">
                <span>Nearest Street Address</span>
              </label>
              <button
                type="button"
                onClick={handleRefreshLocation}
                disabled={isResolvingAddress}
                className="text-[10px] text-teal-400 hover:text-teal-300 flex items-center gap-1 font-bold transition disabled:opacity-50"
              >
                <RefreshCw className={`w-2.5 h-2.5 ${isResolvingAddress ? 'animate-spin' : ''}`} />
                <span>{isResolvingAddress ? 'Resolving GPS...' : 'Refresh Address'}</span>
              </button>
            </div>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. 1000 University Center Ln, Lawrenceville, GA 30043"
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white placeholder-slate-500 focus:ring-1 focus:ring-teal-500 outline-none text-xs font-medium"
            />
          </div>

          {/* Hazard Title */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-[11px]">
              Hazard Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`Road Hazard on ${roadName || address.split(',')[0] || 'Corridor'}`}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white placeholder-slate-500 focus:ring-1 focus:ring-teal-500 outline-none text-xs"
            />
          </div>

          {/* Severity & Damage Risk with Matching Dual Coding & Accessible Palette */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 font-semibold text-[11px]">Severity Level</label>
              <span className="text-[10px] text-slate-400">Matches Map Pin Colors & Symbols</span>
            </div>
            
            {/* 4-Option Segmented Selector with Matching Dual Coding (No green ring, self-colored borders) */}
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { 
                  value: 'minor' as SeverityLevel, 
                  label: 'Minor', 
                  symbol: '●', 
                  activeClass: 'border-2 border-sky-400 bg-sky-950/70 text-sky-200' 
                },
                { 
                  value: 'moderate' as SeverityLevel, 
                  label: 'Moderate', 
                  symbol: '◆', 
                  activeClass: 'border-2 border-amber-400 bg-amber-950/70 text-amber-200' 
                },
                { 
                  value: 'severe' as SeverityLevel, 
                  label: 'Severe', 
                  symbol: '▲', 
                  activeClass: 'border-2 border-orange-500 bg-orange-950/70 text-orange-200' 
                },
                { 
                  value: 'critical' as SeverityLevel, 
                  label: 'Critical', 
                  symbol: '▲', 
                  activeClass: 'border-2 border-orange-700 bg-orange-950/90 text-orange-100' 
                },
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSeverity(opt.value)}
                  className={`py-1.5 px-1 rounded-lg text-center transition flex flex-col items-center justify-center gap-0.5 ${
                    severity === opt.value
                      ? `${opt.activeClass} font-bold shadow-md`
                      : 'border border-slate-700 bg-slate-800/80 text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span className="text-xs leading-none">{opt.symbol}</span>
                  <span className="text-[10px] leading-tight">{opt.label}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <div>
                <label className="block text-slate-300 font-semibold mb-1 text-[11px]">Severity Category</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-medium focus:ring-1 focus:ring-teal-500 outline-none text-xs"
                >
                  <option value="minor">● Minor - Surface Dip (Sky Blue)</option>
                  <option value="moderate">◆ Moderate - Noticeable Bump (Amber-Gold)</option>
                  <option value="severe">▲ Severe - Heavy Jar / Rim Risk (Dark Orange)</option>
                  <option value="critical">▲ Critical - Immediate Hazard (Deep Orange)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1 text-[11px]">Damage Risk</label>
                <select
                  value={damageRisk}
                  onChange={(e) => setDamageRisk(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-medium focus:ring-1 focus:ring-teal-500 outline-none text-xs"
                >
                  <option value="Tire / Rim Damage">Tire / Rim Damage</option>
                  <option value="Suspension / Alignment">Suspension Risk</option>
                  <option value="Loss of Control Hazard">Axle / Control Hazard</option>
                  <option value="Cosmetic">Cosmetic Damage</option>
                </select>
              </div>
            </div>
          </div>

          {/* Landmark / Specific Location */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-[11px]">
              Landmark / Specific Location
            </label>
            <input
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. Near GGC Student Center / Right Lane / Turn In"
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white placeholder-slate-500 focus:ring-1 focus:ring-teal-500 outline-none text-xs"
            />
          </div>

          {/* Dynamic Automated Dispatch Authority Badge Card */}
          <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex items-start space-x-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
              {assignedAuth.id === 'GGC' ? <GraduationCap className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-slate-300 tracking-wider">
                  Automated Dispatch Routing
                </span>
                <span className="text-[10px] font-bold px-2 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-700">
                  {assignedAuth.slaTurnaround} Turnaround
                </span>
              </div>
              <div className="text-sm font-bold text-white mt-0.5 truncate">
                {assignedAuth.name}
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                {classification.matchReason}
              </div>
              <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-200 font-mono">
                <span className="flex items-center gap-1">
                  <Mail className="w-3 h-3 text-emerald-400" /> {assignedAuth.contactEmail}
                </span>
                <span>☎ {assignedAuth.potholeHotline}</span>
              </div>
            </div>
          </div>

          {/* Notes & Driver Details */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1 text-[11px]">
              Notes & Driver Details
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Right lane dip, approx 4 inches deep, water pooling..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white placeholder-slate-500 focus:ring-1 focus:ring-teal-500 outline-none resize-none text-xs"
            />
          </div>

          {/* Optional Reporter Name */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <div>
              <label className="block text-slate-400 text-[10px] mb-0.5">Your Name (Optional)</label>
              <input
                type="text"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Student / Driver Name"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-[11px]"
              />
            </div>
            <div>
              <label className="block text-slate-400 text-[10px] mb-0.5">Your Email (Optional)</label>
              <input
                type="email"
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="For status updates"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-[11px]"
              />
            </div>
          </div>

          {/* Validation Errors */}
          {validationErrors.length > 0 && (
            <div className="bg-rose-950/60 border border-rose-800 rounded-xl p-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-rose-300 font-bold text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Please fix the following issues:</span>
              </div>
              <ul className="list-disc list-inside text-rose-200 text-[10px] space-y-0.5">
                {validationErrors.map((err, idx) => (
                  <li key={idx}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Fixed Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-800 shrink-0 mt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white font-bold shadow-md shadow-emerald-600/25 transition active:scale-95 flex items-center gap-1.5 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Submitting Road Report...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Submit Road Report</span>
                </>
              )}
            </button>
          </div>

        </form>

      </div>

      <PermissionRationaleModal
        isOpen={showLocationRationale}
        type="location"
        title="Location Access"
        rationale="SansPotholes needs your device GPS coordinates to pinpoint the road defect location on the map."
        confirmLabel="Allow Location"
        onConfirm={executeRefreshLocation}
        onCancel={() => setShowLocationRationale(false)}
      />

      <PermissionRationaleModal
        isOpen={showCameraRationale}
        type="camera"
        title="Camera & Photo Access"
        rationale="SansPotholes uses your camera or photo library to document road surface conditions for public works dispatch."
        confirmLabel="Open Camera / Upload"
        onConfirm={executeLaunchCamera}
        onCancel={() => setShowCameraRationale(false)}
      />
    </div>
  );
};
