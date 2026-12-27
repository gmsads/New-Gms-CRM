import DateInput from '../../../components/ui/DateInput';
import { dial } from '../../../modules/calls/openCall';
import { yearOptions } from '../../../utils/years';
import DateRangeFields from '../../../components/ui/DateRangeFields';
import { inDateRange } from '../../../components/ui/dateRange';
import React, { useState, useRef, useEffect } from 'react';
import { MapPin, CheckCircle2, Clock, Plus, Truck, AlertCircle, RefreshCw, Filter, X, Search, Camera, User, Phone as PhoneIcon, Building, Calendar as CalendarIcon, FileText, MessageCircle, MoreVertical, Navigation, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import useApi from '../../../hooks/useApi';
import { visitApi } from '../../../services/api';
import { dayValue } from '../../../utils/customer';
import { assetUrl } from '../../../utils/assetUrl';
import { Link, useSearchParams } from 'react-router-dom';
import MakeProspectDialog from '../../field/MakeProspectDialog';
import { fromRow, outcomeOf, prospectPath, visitDate, waLink } from '../../field/visitFormat';
import TodayWorkWidget from '../../../components/widgets/TodayWorkWidget';

const typeColors = {
  Installation: 'bg-purple-50 text-purple-700 border-purple-100',
  Survey: 'bg-cyan-50 text-cyan-700 border-cyan-100',
  Maintenance: 'bg-orange-50 text-orange-700 border-orange-100',
  Shoot: 'bg-pink-50 text-pink-700 border-pink-100',
  Visit: 'bg-indigo-50 text-indigo-700 border-indigo-100',
};

const blankVisit = () => ({
  clientName: '',
  phone: '',
  businessName: '',
  date: dayValue(new Date()),
  location: '',
  gps: null,
  purpose: '',
  remark: '',
  status: 'follow-up',
  followUpDate: '',
  photo: null,
});

const TYPES = ['All', 'Installation', 'Survey', 'Maintenance', 'Shoot', 'Visit'];

const OperationsDashboard = () => {
  const { user } = useAuth();
  const { data, loading, error, refetch, request } = useApi('/visits');
  const [filter, setFilter] = useState('All');
  const [params, setParams] = useSearchParams();
  const [menu, setMenu] = useState(null); // the open Actions menu: { visit, top, right }
  const [making, setMaking] = useState(null); // the visit being made a prospect
  const [recording, setRecording] = useState(null); // a planned visit being recorded
  const [saving, setSaving] = useState(false);

  // Location Access Check & Live Tracking for Admin Monitoring
  const [locationStatus, setLocationStatus] = useState('checking'); // 'checking', 'granted', 'denied', 'error'
  const [currentCoords, setCurrentCoords] = useState(null);
  const [showLocationWarningModal, setShowLocationWarningModal] = useState(false);

  const checkAndStartLocationTracking = () => {
    if (!navigator.geolocation) {
      setLocationStatus('error');
      setShowLocationWarningModal(true);
      return;
    }

    setLocationStatus('checking');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setCurrentCoords({ latitude, longitude, accuracy });
        setLocationStatus('granted');
        setShowLocationWarningModal(false);

        if (user && user.token) {
          try {
            await visitApi.recordPing({
              latitude,
              longitude,
              accuracy,
              status: 'Active (Field Visits Menu)',
              locationName: `Lat ${latitude.toFixed(4)}, Lng ${longitude.toFixed(4)}`
            }, user.token);
          } catch (e) {
            console.error('Ping error:', e);
          }
        }
      },
      (err) => {
        console.warn('Geolocation error or permission denied:', err);
        setLocationStatus('denied');
        setShowLocationWarningModal(true);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    checkAndStartLocationTracking();

    const interval = setInterval(() => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(async (pos) => {
          const { latitude, longitude, accuracy } = pos.coords;
          setCurrentCoords({ latitude, longitude, accuracy });
          if (user && user.token) {
            try {
              await visitApi.recordPing({
                latitude,
                longitude,
                accuracy,
                status: 'Active (Field Operations)',
                locationName: `Lat ${latitude.toFixed(4)}, Lng ${longitude.toFixed(4)}`
              }, user.token);
            } catch (e) {}
          }
        }, () => {});
      }
    }, 60000);

    return () => clearInterval(interval);
  }, [user]);

  // Modals state
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [newVisitModalOpen, setNewVisitModalOpen] = useState(false);

  // Search state
  const [searchPhone, setSearchPhone] = useState('');
  const [searchCompany, setSearchCompany] = useState('');
  const [foundVisit, setFoundVisit] = useState(null);
  const [searchError, setSearchError] = useState('');

  // New Visit Form state
  const [newVisitForm, setNewVisitForm] = useState(blankVisit);
  const [photoPreview, setPhotoPreview] = useState(null);

  // Camera state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState("environment");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (!newVisitModalOpen) {
      stopCamera();
    }
  }, [newVisitModalOpen]);

  const startCamera = async (mode = cameraFacingMode) => {
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      setCameraFacingMode(mode);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } });
      streamRef.current = stream;
      setIsCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      console.error("Camera access denied:", err);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        setIsCameraOpen(true);
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }, 50);
      } catch (fallbackErr) {
        alert("Unable to access camera. Please allow camera permissions in your browser.");
      }
    }
  };

  const toggleCameraFacingMode = async () => {
    const nextMode = cameraFacingMode === "environment" ? "user" : "environment";
    await startCamera(nextMode);
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraOpen(false);
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const context = canvasRef.current.getContext('2d');
      canvasRef.current.width = videoRef.current.videoWidth;
      canvasRef.current.height = videoRef.current.videoHeight;
      
      if (cameraFacingMode === "user") {
        context.translate(canvasRef.current.width, 0);
        context.scale(-1, 1);
      }
      context.drawImage(videoRef.current, 0, 0, canvasRef.current.width, canvasRef.current.height);
      if (cameraFacingMode === "user") {
        context.setTransform(1, 0, 0, 1, 0, 0);
      }
      
      const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.85);
      setPhotoPreview(dataUrl);
      
      fetch(dataUrl)
        .then(res => res.blob())
        .then(blob => {
          const file = new File([blob], "visit_photo.jpg", { type: "image/jpeg" });
          setNewVisitForm(prev => ({ ...prev, photo: file }));
        });
        
      stopCamera();
    }
  };

  // /field?record=<visit> opens the form for a planned visit.
  const recordId = params.get('record');
  useEffect(() => {
    if (!recordId || !user?.token) return;
    visitApi.detail(recordId, user.token).then(({ data: v }) => {
      if (!v.canRecord) { alert('This visit is already recorded.'); return; }
      setPhotoPreview(null);
      setRecording(v.id);
      setNewVisitForm({ ...blankVisit(), clientName: v.contact, phone: v.phone, businessName: v.business, purpose: v.purpose, remark: v.remark });
      setNewVisitModalOpen(true);
    }).catch((e) => alert(e.message)).finally(() => setParams({}, { replace: true }));
  }, [recordId, user?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const openMenu = (e, visit) => {
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ visit, top: Math.min(r.bottom + 4, window.innerHeight - 270), right: Math.max(8, window.innerWidth - r.right) });
  };
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (e.type !== 'keydown' || e.key === 'Escape') setMenu(null); };
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); window.removeEventListener('keydown', close); };
  }, [menu]);

  const currentDate = new Date();
  const [yearFilter, setYearFilter] = useState(currentDate.getFullYear().toString());
  const [monthFilter, setMonthFilter] = useState((currentDate.getMonth() + 1).toString().padStart(2, '0'));
  // Custom dates (From – To). Picking dates sets Year/Month to All, and the other way round.
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const rangeOn = !!(dateRange.from || dateRange.to);
  const pickDates = (r) => { setDateRange(r); if (r.from || r.to) { setYearFilter('All'); setMonthFilter('All'); } };

  const visits = data?.data || [];
  
  const filtered = visits.filter(v => {
    if (rangeOn) return inDateRange(v.scheduledDate, dateRange.from, dateRange.to);
    if (!v.scheduledDate) return yearFilter === 'All' && monthFilter === 'All';
    const vDate = new Date(v.scheduledDate);
    if (isNaN(vDate.getTime())) return yearFilter === 'All' && monthFilter === 'All';
    
    const matchYear = yearFilter === 'All' || vDate.getFullYear().toString() === yearFilter;
    const matchMonth = monthFilter === 'All' || (vDate.getMonth() + 1).toString().padStart(2, '0') === monthFilter;
    
    return matchYear && matchMonth;
  });

  const handleSearch = (e) => {
    if (e) e.preventDefault();
    setSearchError('');

    if (!searchPhone) {
      setSearchError('10-Digit Mobile Number is required');
      return;
    }
    if (searchPhone.length !== 10) {
      setSearchError('Mobile Number must be exactly 10 digits');
      return;
    }
    if (!searchCompany.trim()) {
      setSearchError('Business Name is required');
      return;
    }
    
    // Check if visit exists for this phone or company (using generic match since 'visits' may have different structure)
    const match = visits.find(v => 
      (v.phone?.includes(searchPhone) || v.clientPhone?.includes(searchPhone)) || 
      (v.businessName?.toLowerCase().includes(searchCompany.toLowerCase()) || v.company?.toLowerCase().includes(searchCompany.toLowerCase()))
    );
    
    setSearchModalOpen(false);
    
    if (match) {
      setFoundVisit(match);
      setDetailsModalOpen(true);
    } else {
      startVisit({ phone: searchPhone, businessName: searchCompany.trim() }); // nothing left over from the last visit
    }
  };

  const handleGetLocation = () => {
    if (navigator.geolocation) {
      // Show loading state immediately
      setNewVisitForm(prev => ({ ...prev, location: 'Fetching address...', gps: null }));
      
      navigator.geolocation.getCurrentPosition(async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const gps = { gpsLat: lat, gpsLng: lon }; // the exact point goes with the visit, not only the place name
        
        try {
          // Using BigDataCloud's free client-side reverse geocoding API
          const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
          const data = await response.json();
          
          const addressParts = [data.locality, data.principalSubdivision, data.countryName].filter(Boolean);
          const locationName = addressParts.length > 0 ? addressParts.join(', ') : `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
          
          setNewVisitForm(prev => ({
            ...prev,
            location: locationName,
            gps
          }));
        } catch (error) {
          console.error("Reverse geocoding failed:", error);
          setNewVisitForm(prev => ({
            ...prev,
            location: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
            gps
          }));
        }
      }, () => {
        setNewVisitForm(prev => ({ ...prev, location: '', gps: null }));
        alert("Unable to retrieve your location. Please allow location access in your browser.");
      });
    } else {
      alert("Geolocation not supported.");
    }
  };

  // A visit for a later day is only planned: photo and outcome come when it is made.
  const planning = !recording && newVisitForm.date > dayValue(new Date());
  const startVisit = (v = {}) => {
    setPhotoPreview(null);
    setRecording(null);
    setNewVisitForm({ ...blankVisit(), ...v });
    setNewVisitModalOpen(true);
  };

  const handleScheduleVisit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!planning && (!newVisitForm.location || newVisitForm.location === 'Fetching address...')) {
      alert("Location is required. Please click 'Get Location'.");
      return;
    }
    if (!planning && !photoPreview) {
      alert("Visit Photo is required. Please capture a photo.");
      return;
    }
    
    setSaving(true);
    try {
      const payload = {
        title: `Visit for ${newVisitForm.businessName}`,
        businessName: newVisitForm.businessName,
        clientName: newVisitForm.clientName,
        phone: newVisitForm.phone,
        location: newVisitForm.location === 'Fetching address...' ? '' : newVisitForm.location,
        ...newVisitForm.gps,
        purpose: newVisitForm.purpose,
        remark: newVisitForm.remark,
        status: planning ? 'Scheduled' : newVisitForm.status,
        followUpDate: (!planning && newVisitForm.status === 'follow-up' && newVisitForm.followUpDate) || undefined,
        scheduledDate: newVisitForm.date,
        photo: planning ? undefined : photoPreview,
        assignedTo: user?.id || user?._id // Add assigned user to show in the table
      };
      
      await request('POST', recording ? `/visits/${recording}/record` : '/visits', payload);
      alert(planning ? 'Visit planned.' : 'Visit saved.');
      setRecording(null);
      setNewVisitModalOpen(false);
      setPhotoPreview(null);
      refetch(); // Reload the table data
    } catch (err) {
      alert('The visit was not saved: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // Format date as dd-mm-yyyy for display
  const formatDateDisplay = (dateString) => {
    if (!dateString) return '';
    const [year, month, day] = dateString.split('-');
    return `${day}-${month}-${year}`;
  };

  return (
    <div className="space-y-4 sm:space-y-6 lg:space-y-8 animate-in fade-in duration-700 relative min-w-0">
      {/* Location Status & Admin Verification Banner */}
      {locationStatus === 'granted' ? (
        <div className="rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-4 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in duration-300">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center font-bold shrink-0">
              <Navigation className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <p className="font-extrabold text-sm flex items-center gap-2">
                Location Access OK — Live GPS Tracking Active
                <span className="bg-emerald-800/80 px-2 py-0.5 rounded text-[10px] font-bold">VERIFIED</span>
              </p>
              <p className="text-xs text-emerald-100 mt-0.5">
                Your location & onsite duration are being logged accurately for Admin verification and daily reporting.
              </p>
            </div>
          </div>
          {currentCoords && (
            <span className="text-xs bg-white/10 px-3 py-1.5 rounded-xl border border-white/20 shrink-0 font-mono">
              📍 {currentCoords.latitude.toFixed(4)}, {currentCoords.longitude.toFixed(4)}
            </span>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-gradient-to-r from-red-600 via-rose-700 to-amber-700 text-white p-4.5 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-in slide-in-from-top-2 duration-300">
          <div className="flex items-start gap-3.5">
            <div className="h-11 w-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <ShieldAlert className="h-6 w-6 text-amber-200" />
            </div>
            <div>
              <p className="font-black text-sm sm:text-base leading-snug">
                ⚠️ Location Access is OFF or Permission Denied!
              </p>
              <p className="text-xs sm:text-sm text-red-100 mt-1 leading-relaxed">
                Admin requires verified location access during field visits to check where business visits occur and calculate exact time spent on client locations versus elsewhere.
              </p>
            </div>
          </div>
          <button
            onClick={checkAndStartLocationTracking}
            className="btn-icon-sm px-4 py-2.5 rounded-xl bg-white text-red-700 hover:bg-red-50 font-extrabold text-xs sm:text-sm transition-all shadow-md active:scale-95 shrink-0 flex items-center gap-1.5"
          >
            <Navigation className="h-4 w-4" /> Turn ON Location Access
          </button>
        </div>
      )}

      <div className="py-4 border-b border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 sm:gap-6 min-w-0">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-slate-900 truncate">
            Field Operations
          </h1>
          <p className="text-xs sm:text-sm lg:text-lg text-slate-500 font-medium mt-1 sm:mt-2 break-words">
            Manage and track your field visits and operational activities.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap gap-2 sm:gap-3 w-full md:w-auto shrink-0">
           <button onClick={() => refetch()} className="btn-icon-sm flex-1 sm:flex-none h-10 px-4 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs sm:text-sm font-bold shadow-sm hover:bg-slate-50 transition-all flex items-center justify-center gap-2">
             <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
             Sync
           </button>
           <button onClick={() => { setSearchPhone(''); setSearchCompany(''); setSearchModalOpen(true); }} className="btn-icon-sm flex-1 sm:flex-none h-10 px-4 sm:px-6 rounded-xl text-white text-xs sm:text-sm font-bold shadow-lg shadow-blue-900/20 hover:opacity-90 transition-all active:scale-95 flex items-center justify-center gap-2" style={{ background: "linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)" }}>
             <Plus className="h-4 w-4 shrink-0" /> Add Visit
           </button>
        </div>
      </div>

      <TodayWorkWidget />

      {loading && !data ? (
        <div className="flex h-96 items-center justify-center"><RefreshCw className="h-8 w-8 animate-spin text-blue-600" /></div>
      ) : error ? (
        <div className="p-6 text-sm text-red-500 bg-red-50 rounded-xl border border-red-200">Error loading operations: {error}</div>
      ) : (
        <div className="bg-white rounded-[1.8rem] sm:rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden flex flex-col min-w-0">
          <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-50/50 min-w-0">
            <div>
              <h2 className="text-xl font-black text-slate-900 tracking-tight">Visit Collections</h2>
              <p className="text-sm font-medium text-slate-500 mt-1">Manage and track your field operations</p>
            </div>
            <div className="flex flex-wrap items-end gap-3 w-full sm:w-auto">
              <DateRangeFields from={dateRange.from} to={dateRange.to} onChange={pickDates} className="w-full sm:w-[320px]" fieldClassName="!rounded-xl" />
              <select 
                value={yearFilter} 
                onChange={e => { setYearFilter(e.target.value); setDateRange({ from: '', to: '' }); }}
                className="h-10 px-4 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 outline-none focus:border-[#003366] focus:ring-2 focus:ring-[#003366]/20 transition-all shadow-sm appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%2394a3b8%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_0.8rem_center] bg-[length:0.6rem] pr-8"
              >
                <option value="All">All Years</option>
                {yearOptions().map(y => <option key={y} value={y}>{y}</option>)}
              </select>
              <select 
                value={monthFilter} 
                onChange={e => { setMonthFilter(e.target.value); setDateRange({ from: '', to: '' }); }}
                className="h-10 px-4 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 outline-none focus:border-[#003366] focus:ring-2 focus:ring-[#003366]/20 transition-all shadow-sm appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%2394a3b8%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_0.8rem_center] bg-[length:0.6rem] pr-8"
              >
                <option value="All">All Months</option>
                <option value="01">January</option>
                <option value="02">February</option>
                <option value="03">March</option>
                <option value="04">April</option>
                <option value="05">May</option>
                <option value="06">June</option>
                <option value="07">July</option>
                <option value="08">August</option>
                <option value="09">September</option>
                <option value="10">October</option>
                <option value="11">November</option>
                <option value="12">December</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100">
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-slate-400">Business Details</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-slate-400">Visit Info</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-slate-400">Outcome / Remark</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-slate-400 text-center">Status</th>
                  <th className="py-4 px-6 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length > 0 ? filtered.map(visit => (
                  <tr key={visit._id || Math.random()} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="py-4 px-6">
                      <Link to={`/visits/${visit._id}`} className="inline-flex min-h-8 items-center text-sm font-black text-slate-900 underline decoration-slate-300 underline-offset-4 hover:text-[#003366] hover:decoration-[#003366]">{visit.businessName || visit.company || visit.clientName || 'Visit'}</Link>
                      <div className="flex items-center gap-3 mt-0.5">
                        <p className="text-xs font-bold text-slate-500">{visit.phone || visit.clientPhone || 'No Phone'}</p>
                        {(visit.phone || visit.clientPhone) && (
                          <div className="flex items-center gap-1.5">
                            <a href={`tel:${visit.phone || visit.clientPhone}`} onClick={dial} className="h-6 w-6 rounded-full bg-blue-50 flex items-center justify-center text-blue-600 hover:bg-blue-100 hover:text-blue-700 transition-colors shadow-sm" title="Call">
                              <PhoneIcon className="h-3 w-3" />
                            </a>
                            <a href={waLink(visit.phone || visit.clientPhone)} target="_blank" rel="noopener noreferrer" className="h-6 w-6 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 hover:bg-emerald-100 hover:text-emerald-700 transition-colors shadow-sm" title="WhatsApp">
                              <MessageCircle className="h-3 w-3" />
                            </a>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 text-slate-400 text-[10px] font-bold uppercase tracking-widest">
                        <MapPin className="h-3 w-3" />
                        <span className="truncate max-w-[150px]">{visit.locationName || visit.location || 'Unknown'}</span>
                      </div>
                    </td>
                    <td className="py-4 px-6">
                      <p className="text-sm font-bold text-slate-700 flex items-center gap-1.5"><CalendarIcon className="h-3.5 w-3.5 text-slate-400"/> {visit.scheduledDate ? visitDate(visit.scheduledDate) : 'N/A'}</p>
                      <p className="text-xs font-bold text-slate-500 mt-1">{visit.purpose || visit.visitType || 'Visit'}</p>
                    </td>
                    <td className="py-4 px-6">
                      <p className="text-sm font-bold text-slate-800 line-clamp-2">{visit.remark || visit.notes || 'No remarks added.'}</p>
                      {visit.mediaUploads?.[0] && <a href={assetUrl(visit.mediaUploads[0])} target="_blank" rel="noopener noreferrer" className="mt-1 mr-2 inline-block text-xs font-bold text-[#003366] underline">View photo</a>}
                      {visit.followUpDate && (
                        <div className="inline-flex items-center gap-1.5 mt-1.5 text-[#003366] bg-[#003366]/5 px-2 py-1 rounded border border-[#003366]/10 text-[10px] font-black uppercase tracking-widest">
                          <Clock className="h-3 w-3" /> Next Follow-up: {visitDate(visit.followUpDate)}
                        </div>
                      )}
                    </td>
                    <td className="py-4 px-6 text-center">
                      <span className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${outcomeOf(visit.status, visit.made).chip}`}>{outcomeOf(visit.status, visit.made).label}</span>
                      {visit.prospect && <span className="mt-1 block text-xs font-semibold text-emerald-700">Now a prospect</span>}
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button type="button" onClick={(e) => openMenu(e, visit)} aria-haspopup="menu" aria-expanded={menu?.visit._id === visit._id} aria-label={`Actions for ${visit.businessName || 'this visit'}`} className="h-11 w-11 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-[#003366] hover:bg-slate-100 transition-colors">
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan="5" className="py-20 text-center">
                      <div className="mx-auto w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center border border-slate-100 mb-4 shadow-sm">
                        <Truck className="h-8 w-8 text-slate-300" />
                      </div>
                      <p className="text-sm font-black text-slate-500 uppercase tracking-[0.15em]">No Visits Found</p>
                      <p className="text-xs font-bold text-slate-400 mt-2 max-w-sm mx-auto">We couldn't find any visits matching your selected year and month. Adjust filters or schedule a new one.</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} aria-hidden="true" />
          <div role="menu" aria-label="Visit actions" onClick={() => setMenu(null)} style={{ top: menu.top, right: menu.right }}
            className="fixed z-50 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 text-left shadow-xl [&>*]:flex [&>*]:min-h-11 [&>*]:w-full [&>*]:items-center [&>*]:gap-2.5 [&>*]:px-4 [&>*]:text-sm [&>*]:font-semibold [&>*]:text-slate-800 [&>*:hover]:bg-slate-50">
            <Link role="menuitem" to={`/visits/${menu.visit._id}`}><FileText className="h-4 w-4" /> See details</Link>
            {menu.visit.prospect
              ? <Link role="menuitem" to={prospectPath(user, menu.visit.prospect.phone, menu.visit.prospect.assignedTo)}><User className="h-4 w-4" /> Open prospect</Link>
              : menu.visit.made && <button type="button" role="menuitem" onClick={() => setMaking(fromRow(menu.visit))}><User className="h-4 w-4" /> Make prospect</button>}
            {!menu.visit.made && !/^cancel/i.test(menu.visit.status || '') && <Link role="menuitem" to={`/field?record=${menu.visit._id}`}><Camera className="h-4 w-4" /> Record this visit</Link>}
            {menu.visit.phone && <a role="menuitem" href={`tel:${menu.visit.phone}`} onClick={dial}><PhoneIcon className="h-4 w-4" /> Call</a>}
            {menu.visit.phone && <a role="menuitem" href={waLink(menu.visit.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
          </div>
        </>
      )}
      {making && <MakeProspectDialog visit={making} onClose={() => setMaking(null)} onDone={(r) => { setMaking(null); alert(r.joined || r.already ? 'This visit is now part of the prospect.' : 'Prospect made from this visit.'); refetch(); }} />}

      {/* --- Search Visit Modal --- */}
      {searchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
          <div className="w-full max-w-md rounded-xl border bg-white shadow-2xl overflow-hidden p-8 relative">
            <button onClick={() => setSearchModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-900">
              <X className="h-5 w-5" />
            </button>
            <h2 className="text-2xl font-bold text-center mb-6 text-slate-900">Search Visit</h2>
            {searchError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-lg">
                {searchError}
              </div>
            )}
            <form onSubmit={handleSearch} className="space-y-4">
              <div>
                <label className="text-sm font-bold text-slate-800 mb-2 block">10-Digit Mobile Number:</label>
                <input 
                  value={searchPhone} 
                  onChange={e => {
                    setSearchError('');
                    setSearchPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                  }} 
                  placeholder="Enter mobile number" 
                  className="h-10 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#003366]" 
                />
              </div>
              <div>
                <label className="text-sm font-bold text-slate-800 mb-2 block">Business Name:</label>
                <input 
                  value={searchCompany} 
                  onChange={e => {
                    setSearchError('');
                    setSearchCompany(e.target.value);
                  }} 
                  placeholder="Enter business name" 
                  className="h-10 w-full rounded border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#003366]" 
                />
              </div>
              <button
                type="submit"
                className="w-full h-10 rounded text-white font-semibold text-sm transition-colors hover:opacity-90 mt-2"
                style={{ background: '#003366' }}
              >
                Search
              </button>
            </form>
          </div>
        </div>
      )}

      {/* --- Visit Details Modal (Found Visit) --- */}
      {detailsModalOpen && foundVisit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 modal-backdrop">
          <div className="w-full max-w-lg rounded-3xl border border-white/20 bg-white shadow-2xl overflow-hidden p-8 relative animate-in zoom-in-95 duration-200">
            <button onClick={() => setDetailsModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 transition-colors bg-slate-100 hover:bg-slate-200 rounded-full p-1.5">
              <X className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-4 mb-6 pb-6 border-b border-slate-100">
              <div className="h-14 w-14 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0 border border-emerald-100">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div>
                <h2 className="text-2xl font-black text-slate-900 tracking-tight">Visit Record Found</h2>
                <p className="text-sm font-medium text-slate-500 mt-1">Existing details for <span className="font-bold text-slate-700">{searchPhone || searchCompany}</span></p>
              </div>
            </div>
            
            <div className="space-y-4 mb-8">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Business Name</p>
                  <p className="text-sm font-black text-slate-900">{foundVisit.businessName || foundVisit.company || 'N/A'}</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Phone</p>
                  <p className="text-sm font-black text-slate-900">{foundVisit.phone || foundVisit.clientPhone || 'N/A'}</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Date Scheduled</p>
                  <p className="text-sm font-black text-slate-900">{foundVisit.scheduledDate ? visitDate(foundVisit.scheduledDate) : 'N/A'}</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Purpose</p>
                  <p className="text-sm font-black text-slate-900">{foundVisit.purpose || foundVisit.visitType || 'N/A'}</p>
                </div>
                <div className="col-span-2 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Location</p>
                  <p className="text-sm font-black text-slate-900 flex items-center gap-2"><MapPin className="h-4 w-4 text-[#003366]/60"/> {foundVisit.locationName || foundVisit.location || 'N/A'}</p>
                </div>
              </div>
            </div>
            <div className="mb-2 grid gap-2 sm:grid-cols-2">
              <Link to={`/visits/${foundVisit._id}`} className="flex h-12 items-center justify-center rounded-2xl border border-slate-200 text-sm font-bold text-[#003366] hover:bg-slate-50">See this visit</Link>
              <button type="button" onClick={() => { setDetailsModalOpen(false); startVisit({ clientName: foundVisit.clientName || '', phone: foundVisit.phone || searchPhone, businessName: foundVisit.businessName || searchCompany.trim() }); }} className="h-12 rounded-2xl bg-[#003366] text-sm font-bold text-white hover:opacity-90">Add another visit</button>
            </div>
            <button onClick={() => setDetailsModalOpen(false)} className="w-full h-12 rounded-2xl border border-slate-200 bg-white text-slate-700 font-bold text-sm hover:bg-slate-50 transition-colors shadow-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* --- New Visit Modal --- */}
      {newVisitModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 modal-backdrop">
          <div className="w-full max-w-3xl rounded-[2rem] border border-white/20 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[95vh] animate-in slide-in-from-bottom-4 duration-300">
            <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 bg-slate-50 shrink-0">
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-3 tracking-tight">
                  <div className="h-10 w-10 rounded-xl flex items-center justify-center text-white shadow-sm shrink-0" style={{ background: "linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)" }}>
                    <Plus className="h-5 w-5" />
                  </div>
                  {recording ? 'Record Visit' : planning ? 'Plan a Visit' : 'Add Visit'}
                </h2>
                <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1 pl-0 sm:pl-[52px]">{planning ? 'Record the photo and outcome when you make the visit.' : 'Take a photo at the client and say how it went.'}</p>
              </div>
              <button onClick={() => setNewVisitModalOpen(false)} className="text-slate-400 hover:text-slate-800 transition-colors bg-white hover:bg-slate-100 rounded-full p-2.5 shadow-sm border border-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form id="visit-form" onSubmit={handleScheduleVisit} className="p-4 sm:p-8 flex-1 overflow-y-auto overflow-x-hidden custom-scrollbar bg-white">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-8 mb-6 sm:mb-8">
                <div className="space-y-6">
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Client Name</label>
                    <div className="relative group">
                      <User className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                      <input required value={newVisitForm.clientName} onChange={e => setNewVisitForm({...newVisitForm, clientName: e.target.value})} placeholder="Enter client name" className="h-12 w-full rounded-xl border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Phone Number</label>
                    <div className="relative group">
                      <PhoneIcon className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                      <input required value={newVisitForm.phone} onChange={e => setNewVisitForm({...newVisitForm, phone: e.target.value})} placeholder="10-digit number" className="h-12 w-full rounded-xl border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Business Name</label>
                    <div className="relative group">
                      <Building className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                      <input required value={newVisitForm.businessName} onChange={e => setNewVisitForm({...newVisitForm, businessName: e.target.value})} placeholder="Company or shop name" className="h-12 w-full rounded-xl border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 flex justify-between items-center">
                      Date 
                      <span className="text-xs font-black text-[#003366] bg-[#003366]/5 px-2.5 py-1 rounded-lg border border-[#003366]/10">{formatDateDisplay(newVisitForm.date)}</span>
                    </label>
                    <div className="relative group">
                      <CalendarIcon className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                      <DateInput required disabled={!!recording} value={newVisitForm.date} onChange={e => setNewVisitForm({...newVisitForm, date: e.target.value})} className="h-12 w-full rounded-xl border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Purpose</label>
                    <div className="relative group">
                      <FileText className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                      <input required type="text" value={newVisitForm.purpose} onChange={e => setNewVisitForm({...newVisitForm, purpose: e.target.value})} placeholder="e.g. Site Visit, Installation" className="h-12 w-full rounded-xl border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Location</label>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <div className={`relative flex-1 rounded-xl border-2 flex items-center px-4 min-h-[48px] ${newVisitForm.location ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
                        <MapPin className={`absolute left-4 top-4 h-4 w-4 ${newVisitForm.location ? 'text-emerald-500' : 'text-slate-400'}`} />
                        <span className={`text-sm font-bold pl-7 truncate ${newVisitForm.location ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {newVisitForm.location || 'Click Get to fetch location'}
                        </span>
                      </div>
                      <button type="button" onClick={handleGetLocation} className="btn-icon-sm h-12 w-full sm:w-auto px-5 rounded-xl border-2 border-[#003366]/20 bg-[#003366]/5 text-[#003366] font-bold text-sm hover:border-[#003366] hover:text-[#003366] transition-all flex justify-center items-center gap-2 shrink-0">
                        <MapPin className="h-4 w-4" /> Get
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className={`grid grid-cols-1 md:grid-cols-2 gap-8 border-t border-slate-100 pt-8 ${planning ? 'hidden' : ''}`}>
                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Visit Photo</label>
                  <div className="border-2 border-dashed border-slate-200 rounded-[1.5rem] p-4 text-center hover:bg-slate-50 hover:border-[#003366]/40 transition-all group bg-slate-50/50 relative overflow-hidden flex flex-col items-center justify-center min-h-[160px]">
                    {isCameraOpen ? (
                      <div className="absolute inset-0 z-20 bg-black flex flex-col items-center justify-center">
                        <video ref={videoRef} autoPlay playsInline className={`w-full h-full object-cover ${cameraFacingMode === 'user' ? 'scale-x-[-1]' : ''}`} />
                        
                        {/* Shutter / Capture Photo Button */}
                        <button type="button" onClick={capturePhoto} title="Capture Photo" className="absolute bottom-4 h-14 w-14 bg-white rounded-full border-4 border-slate-300 shadow-xl active:scale-95 transition-transform flex items-center justify-center" />
                        
                        {/* Toggle / Switch Camera Button (Front <-> Back) */}
                        <button type="button" onClick={toggleCameraFacingMode} title="Switch Front/Back Camera" className="btn-icon-sm absolute bottom-4 right-4 z-30 text-white bg-black/60 hover:bg-black/80 backdrop-blur-md px-3.5 py-2 rounded-full flex items-center gap-1.5 text-xs font-bold shadow-lg transition-all active:scale-95 border border-white/20">
                          <RefreshCw className="h-4 w-4 animate-spin-once" />
                          <span>{cameraFacingMode === 'environment' ? 'Selfie / Front' : 'Back Camera'}</span>
                        </button>

                        {/* Close Camera Button */}
                        <button type="button" onClick={stopCamera} title="Close Camera" className="absolute top-3 right-3 z-30 text-white bg-black/60 hover:bg-black/80 backdrop-blur-md p-2 rounded-full border border-white/20 transition-all active:scale-95">
                          <X className="h-5 w-5" />
                        </button>
                      </div>
                    ) : photoPreview ? (
                      <img src={photoPreview} alt="Captured" className="w-full h-full object-cover absolute inset-0 z-0 opacity-40 group-hover:opacity-20 transition-opacity" />
                    ) : null}

                    <div className="relative z-10 flex flex-col items-center w-full">
                      {photoPreview ? (
                        <>
                          <button type="button" onClick={() => startCamera(cameraFacingMode)} className="h-16 w-16 rounded-full shadow-sm flex items-center justify-center mx-auto mb-3 border transition-transform group-hover:scale-110 bg-white/90 text-emerald-600 border-emerald-100">
                            <CheckCircle2 className="h-7 w-7" />
                          </button>
                          <p className="text-sm font-black text-slate-800 mb-1">Retake Photo</p>
                          <button type="button" onClick={() => { setPhotoPreview(null); setNewVisitForm(prev => ({ ...prev, photo: null })); }} className="text-xs text-red-500 font-bold hover:underline mt-0.5">Remove Photo</button>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-center gap-4 mb-3">
                            <button type="button" onClick={() => startCamera("environment")} title="Take Back Camera Photo" className="btn-icon-sm h-16 px-4 rounded-2xl shadow-sm flex flex-col items-center justify-center bg-white text-[#003366] border border-slate-200 hover:bg-[#003366]/5 transition-all group-hover:scale-105 active:scale-95">
                              <Camera className="h-6 w-6 mb-1 text-[#003366]" />
                              <span className="text-[11px] font-black tracking-wide">Back Camera</span>
                            </button>
                            <button type="button" onClick={() => startCamera("user")} title="Take Front Selfie Photo" className="h-16 px-4 rounded-2xl shadow-sm flex flex-col items-center justify-center bg-white text-[#003366] border border-slate-200 hover:bg-[#003366]/5 transition-all group-hover:scale-105 active:scale-95">
                              <User className="h-6 w-6 mb-1 text-emerald-600" />
                              <span className="text-[11px] font-black tracking-wide">Take Selfie</span>
                            </button>
                          </div>
                          <p className="text-sm font-black text-slate-800 mb-1">Choose Back Camera or Selfie</p>
                        </>
                      )}
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Required</p>
                    </div>
                    <canvas ref={canvasRef} className="hidden" />
                  </div>
                </div>

                <div>
                  <div className="space-y-6">
                    <div>
                      <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 block">Status *</label>
                      <select required value={newVisitForm.status} onChange={e => setNewVisitForm({...newVisitForm, status: e.target.value})} className="h-12 w-full rounded-[1rem] border-2 border-slate-100 bg-white px-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200 appearance-none bg-[url('data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%2394a3b8%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E')] bg-no-repeat bg-[position:right_1rem_center] bg-[length:0.7rem]">
                        <option value="follow-up">Follow-up</option>
                        <option value="order confirmed">Order Confirmed</option>
                        <option value="not-interested">Not Interested</option>
                      </select>
                    </div>

                    {!planning && newVisitForm.status === 'follow-up' && (
                      <div className="animate-in fade-in slide-in-from-top-2 duration-300">
                        <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 flex items-center gap-2">
                          Next Follow-up Date *
                        </label>
                        <div className="relative group">
                          <CalendarIcon className="absolute left-4 top-3.5 h-4 w-4 text-slate-400 group-focus-within:text-[#003366] transition-colors" />
                          <DateInput required value={newVisitForm.followUpDate} onChange={e => setNewVisitForm({...newVisitForm, followUpDate: e.target.value})} className="h-12 w-full rounded-[1rem] border-2 border-slate-100 bg-white pl-11 pr-4 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200" />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="text-xs font-black text-slate-700 uppercase tracking-widest mb-2 flex items-center gap-2"><FileText className="h-4 w-4 text-slate-400"/> Remark</label>
                      <textarea rows={newVisitForm.status === 'follow-up' ? 2 : 4} value={newVisitForm.remark} onChange={e => setNewVisitForm({...newVisitForm, remark: e.target.value})} placeholder="Enter remarks..." className="w-full rounded-[1rem] border-2 border-slate-100 bg-white p-5 text-sm font-bold text-slate-800 outline-none focus:border-[#003366] transition-all hover:border-slate-200 resize-none custom-scrollbar" />
                    </div>
                  </div>
                </div>
              </div>
            </form>

            <div className="p-4 sm:p-6 border-t border-slate-100 bg-slate-50 flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 shrink-0 sm:justify-end">
              <button type="button" onClick={() => setNewVisitModalOpen(false)} className="h-12 w-full sm:w-auto px-8 rounded-xl border-2 border-slate-200 bg-white text-slate-600 font-bold text-sm hover:bg-slate-100 transition-colors">
                Cancel
              </button>
              <button type="submit" form="visit-form" disabled={saving} className="h-12 w-full sm:w-auto px-10 rounded-xl text-white font-bold text-sm hover:opacity-90 active:scale-[0.98] transition-all shadow-md shadow-blue-900/20 flex justify-center items-center gap-2" style={{ background: "linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)" }}>
                <CheckCircle2 className="h-5 w-5" /> {saving ? 'Saving' : planning ? 'Plan Visit' : 'Save Visit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Location Access Required Modal */}
      {showLocationWarningModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200 modal-backdrop">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-100 text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-red-600 via-amber-600 to-[#003366]" />
            
            <div className="h-16 w-16 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-inner">
              <ShieldAlert className="h-8 w-8 animate-bounce" />
            </div>

            <h3 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              Location Access Required
            </h3>
            <p className="text-sm font-semibold text-slate-600 mt-2 leading-relaxed">
              To log field visits and operate in the field menu, your browser or device location must be turned ON and permissions granted.
            </p>

            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 my-5 text-left space-y-2">
              <p className="text-xs font-black text-[#003366] uppercase tracking-wider flex items-center gap-1.5">
                <Navigation className="h-4 w-4" /> Why is this checked?
              </p>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                • <strong>Business Location Verification:</strong> Admin checks if you actually visited the designated client business location.<br />
                • <strong>Time & Route Analysis:</strong> Admin reviews how much time you spent on the client site versus on the road or other places.<br />
                • <strong>Live Route Timeline:</strong> Automatic GPS mapping builds your daily visit report.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setShowLocationWarningModal(false)}
                className="flex-1 py-3 px-4 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 transition-colors"
              >
                Dismiss Warning
              </button>
              <button
                type="button"
                onClick={checkAndStartLocationTracking}
                className="flex-1 py-3 px-4 rounded-xl text-white font-extrabold text-xs shadow-lg hover:opacity-95 transition-all flex items-center justify-center gap-2 active:scale-95"
                style={{ background: 'linear-gradient(135deg, #393185 0%, #2559A7 55%, #1479C2 100%)' }}
              >
                <RefreshCw className="h-4 w-4" /> Retest Location Access
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OperationsDashboard;

