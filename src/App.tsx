/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  LayoutDashboard, 
  Database, 
  MessageCircle, 
  FileText, 
  BarChart2, 
  RefreshCw, 
  Download, 
  Upload, 
  PlusCircle, 
  Plus, 
  List, 
  FileSpreadsheet, 
  Send, 
  Search,
  AlertCircle,
  Clock,
  CheckCircle,
  Trash2,
  Edit2,
  X,
  AlertTriangle,
  Info,
  Shield,
  FileCheck,
  PieChart,
  TrendingUp,
  Calendar,
  CheckCheck,
  History,
  RotateCcw,
  LayoutGrid,
  Smartphone,
  QrCode
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TaxPayer, TabType, AppBackup, WaDeviceStatus } from './types.ts';
import { ReportView } from './components/ReportView.tsx';
import { DeviceView } from './components/DeviceView.tsx';
import {
  parseFlexibleDate,
  isSentStatusValue,
  sanitizeSentAt,
  getSentDate,
  isSentInMonth,
  getAvailableReportYears
} from './utils/sentStats.ts';

const GOOGLE_SHEET_URL = "https://script.google.com/macros/s/AKfycbxs6dijT3fsPRDZ_CFc9BTuYbo6nvXEsOHozJyIqrCKz169W8Etg67OgxvpPEcU2aZC/exec";
const STORAGE_KEY = 'samsat_wajib_pajak_data';
const REAL_SENT_LOGS_KEY = 'samsat_real_sent_logs';
const SENT_CLEANUP_FLAG_KEY = 'samsat_sent_at_cleaned_v1';
const TEMPLATE_KEY = 'samsat_template_pesan';
const DEFAULT_TEMPLATE = 'Yth. Bapak/Ibu [Nama], kami informasikan bahwa pajak kendaraan dengan No. Pol [Nopol] akan jatuh tempo pada [Tanggal]. Mohon segera melakukan pembayaran di Samsat Bangli. Terima kasih.';

const loadRealSentLogs = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(REAL_SENT_LOGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const valid = sanitizeSentAt(v);
      if (k && valid) cleaned[k.toUpperCase().trim()] = valid;
    }
    return cleaned;
  } catch {
    return {};
  }
};

const recordRealSentLogs = (nopols: string[], isoDate: string) => {
  if (!nopols.length || !sanitizeSentAt(isoDate)) return;
  try {
    const logs = loadRealSentLogs();
    nopols.forEach(n => {
      const key = String(n || '').toUpperCase().trim();
      if (key) logs[key] = isoDate;
    });
    localStorage.setItem(REAL_SENT_LOGS_KEY, JSON.stringify(logs));
  } catch {
    // Ignore storage quota errors
  }
};

const INITIAL_DATA: TaxPayer[] = [
  {
    nopol: 'DK 4512 PA',
    nama: 'I Wayan Sudiana',
    jatuh_tempo: '2025-11-15',
    no_wa: '6281234567801',
    status: 'sent',
    sent_at: '2025-10-24T09:30:00.000Z',
    timestamp: '2025-10-20T08:00:00.000Z'
  },
  {
    nopol: 'DK 6723 PB',
    nama: 'Ni Made Rai Artini',
    jatuh_tempo: '2025-11-04',
    no_wa: '6281234567802',
    status: 'sent',
    sent_at: '2025-10-28T14:15:00.000Z',
    timestamp: '2025-10-20T08:00:00.000Z'
  },
  {
    nopol: 'DK 8901 PC',
    nama: 'I Nyoman Suardana',
    jatuh_tempo: '2025-11-02',
    no_wa: '6281234567803',
    status: 'pending',
    sent_at: '',
    timestamp: '2025-10-20T08:00:00.000Z'
  },
  {
    nopol: 'DK 2345 PD',
    nama: 'I Ketut Bagiada',
    jatuh_tempo: '2025-11-20',
    no_wa: '6281234567804',
    status: 'sent',
    sent_at: '2025-10-29T10:45:00.000Z',
    timestamp: '2025-10-20T08:00:00.000Z'
  },
  {
    nopol: 'DK 5678 PE',
    nama: 'Ni Wayan Sukerti',
    jatuh_tempo: '2025-11-08',
    no_wa: '6281234567805',
    status: 'pending',
    sent_at: '',
    timestamp: '2025-10-22T11:00:00.000Z'
  },
  {
    nopol: 'DK 3412 PF',
    nama: 'I Gede Agus Pratama',
    jatuh_tempo: '2025-10-31',
    no_wa: '6281234567806',
    status: 'sent',
    sent_at: '2025-10-30T08:05:00.000Z',
    timestamp: '2025-10-20T08:00:00.000Z'
  }
];

const INITIAL_SAMPLE_SENT_AT = new Set(
  INITIAL_DATA.filter(d => d.sent_at).map(d => `${d.nopol}|${d.sent_at}`)
);

export default function App() {
  // --- States ---
  const [isAuthenticated, setIsAuthenticated] = useState(() => localStorage.getItem('samsat_auth') === 'true');
  const [userRole, setUserRole] = useState<'admin' | 'user'>(() => (localStorage.getItem('samsat_role') as any) || 'user');
  const [loginError, setLoginError] = useState('');
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });

  const [allData, setAllData] = useState<TaxPayer[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return INITIAL_DATA;
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const needsCleanup = localStorage.getItem(SENT_CLEANUP_FLAG_KEY) !== 'true';
        const realLogs = loadRealSentLogs();
        const cleanedList = parsed.map((item: any) => {
          const nopol = String(item.nopol || '').toUpperCase().trim();
          let cleanSentAt = sanitizeSentAt(item.sent_at ?? item.tanggal_wa ?? item.tgl_kirim ?? item.waktu_kirim);

          if (needsCleanup && cleanSentAt) {
            const isSample = INITIAL_SAMPLE_SENT_AT.has(`${nopol}|${cleanSentAt}`);
            const isRecordedReal = Boolean(realLogs[nopol]);
            if (!isSample && !isRecordedReal && item.timestamp) {
              const sDt = parseFlexibleDate(cleanSentAt);
              const tDt = parseFlexibleDate(String(item.timestamp));
              if (sDt && tDt && Math.abs(sDt.getTime() - tDt.getTime()) < 5000) {
                cleanSentAt = '';
              }
            }
          }

          const recordedSentAt = realLogs[nopol] || '';
          const isSent =
            isSentStatusValue(item.status) ||
            Boolean(cleanSentAt) ||
            Boolean(recordedSentAt);

          return {
            ...item,
            nopol,
            status: isSent ? ('sent' as const) : ('pending' as const),
            sent_at: isSent ? (cleanSentAt || recordedSentAt || '') : ''
          };
        });
        if (needsCleanup) {
          localStorage.setItem(SENT_CLEANUP_FLAG_KEY, 'true');
        }
        return cleanedList;
      }
      return INITIAL_DATA;
    } catch {
      return INITIAL_DATA;
    }
  });
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard');
  const [reportMode, setReportMode] = useState<'executive' | 'monthly'>('executive');
  const [blastViewMode, setBlastViewMode] = useState<'grid' | 'table'>('grid');
  const [loading, setLoading] = useState(false);
  const [template, setTemplate] = useState(() => localStorage.getItem(TEMPLATE_KEY) || DEFAULT_TEMPLATE);
  const [useAntiBan, setUseAntiBan] = useState(() => localStorage.getItem('samsat_use_antiban') === 'true');
  const [previewTrigger, setPreviewTrigger] = useState(0);
  const [toasts, setToasts] = useState<{ id: number; msg: string; type: 'success' | 'error' | 'warn' | 'info' }[]>([]);
  const [sendingMethod, setSendingMethod] = useState<'wa_web' | 'cloud_api' | 'device'>(() => {
    return (localStorage.getItem('samsat_sending_method') as 'wa_web' | 'cloud_api' | 'device') || 'wa_web';
  });
  const [waConfig, setWaConfig] = useState<{ configured: boolean; hasToken: boolean; hasPhoneId: boolean } | null>(null);
  const [waDeviceStatus, setWaDeviceStatus] = useState<WaDeviceStatus>({
    status: 'disconnected',
    qrDataUrl: null,
    qrUpdatedAt: null,
    device: null,
    lastError: null
  });
  const [blastProgress, setBlastProgress] = useState<{ total: number; sent: number; active: boolean; currentName: string; errors: string[] } | null>(null);
  
  // Modals
  const [deleteTarget, setDeleteTarget] = useState<TaxPayer | null>(null);
  const [editTarget, setEditTarget] = useState<TaxPayer | null>(null);
  
  // Filters
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');
  const [filterName, setFilterName] = useState('');
  const [blastFilterDays, setBlastFilterDays] = useState('all');
  const [blastFilterMonth, setBlastFilterMonth] = useState('all');
  const [blastFilterStatus, setBlastFilterStatus] = useState('all');
  const [blastFilterSearch, setBlastFilterSearch] = useState('');
  const [selectedDashYear, setSelectedDashYear] = useState<number>(() => new Date().getFullYear());
  const [selectedDashMonth, setSelectedDashMonth] = useState<number>(() => new Date().getMonth());

  // --- Effects ---
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(allData));
  }, [allData]);

  useEffect(() => {
    localStorage.setItem(TEMPLATE_KEY, template);
  }, [template]);

  useEffect(() => {
    localStorage.setItem('samsat_use_antiban', String(useAntiBan));
  }, [useAntiBan]);

  useEffect(() => {
    localStorage.setItem('samsat_sending_method', sendingMethod);
    if (sendingMethod === 'cloud_api') {
      checkWaConfigStatus();
    }
  }, [sendingMethod]);

  const checkWaConfigStatus = async () => {
    try {
      const res = await fetch('/api/whatsapp-status');
      if (res.ok) {
        const data = await res.json();
        setWaConfig(data);
      }
    } catch (e) {
      console.error('Gagal mengecek konfigurasi WhatsApp', e);
    }
  };

  const checkWaDeviceStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/wa-device/status');
      if (res.ok) {
        const data: WaDeviceStatus = await res.json();
        setWaDeviceStatus(prev => {
          if (prev.status !== 'connected' && data.status === 'connected') {
            setSendingMethod('device');
          }
          return data;
        });
      }
    } catch (e) {
      console.error('Gagal mengecek status perangkat WhatsApp', e);
    }
  }, []);

  const connectWaDevice = useCallback(async (fresh = false) => {
    try {
      const res = await fetch('/api/wa-device/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fresh })
      });
      const data = await res.json();
      if (res.ok) {
        setWaDeviceStatus({
          status: data.status || 'connecting',
          qrDataUrl: data.qrDataUrl || null,
          qrUpdatedAt: data.qrUpdatedAt || null,
          device: data.device || null,
          lastError: data.lastError || null
        });
      } else {
        showToast(data.error || 'Gagal memulai koneksi WhatsApp', 'error');
      }
    } catch (e: any) {
      showToast(e?.message || 'Gagal menghubungi server perangkat', 'error');
    }
  }, []);

  const disconnectWaDevice = useCallback(async () => {
    try {
      const res = await fetch('/api/wa-device/disconnect', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setWaDeviceStatus({
          status: data.status || 'disconnected',
          qrDataUrl: null,
          qrUpdatedAt: null,
          device: null,
          lastError: null
        });
        showToast('Perangkat WhatsApp berhasil diputuskan', 'info');
      }
    } catch (e: any) {
      showToast(e?.message || 'Gagal memutuskan perangkat', 'error');
    }
  }, []);

  useEffect(() => {
    // Initial fetch from Google Sheet and check WA config + device status
    loadFromGoogleSheet();
    checkWaConfigStatus();
    checkWaDeviceStatus();
  }, [checkWaDeviceStatus]);

  useEffect(() => {
    const shouldPoll =
      currentTab === 'perangkat' ||
      waDeviceStatus.status === 'connecting' ||
      waDeviceStatus.status === 'qr';
    if (!shouldPoll) return;

    const interval = setInterval(() => {
      checkWaDeviceStatus();
    }, 2000);
    return () => clearInterval(interval);
  }, [currentTab, waDeviceStatus.status, checkWaDeviceStatus]);

  // --- Helpers ---
  const showToast = useCallback((msg: string, type: 'success' | 'error' | 'warn' | 'info' = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  }, []);

  const formatDate = (d: string) => {
    if (!d) return '-';
    const date = new Date(d);
    if (isNaN(date.getTime())) return 'Format Tanggal Salah';
    return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const formatSentDateTimeFull = (sentAt?: string, _fallbackTimestamp?: string) => {
    const cleanSentAt = sanitizeSentAt(sentAt);
    if (!cleanSentAt) return 'Tanggal kirim tidak tercatat';
    try {
      const dt = parseFlexibleDate(cleanSentAt);
      if (!dt) return cleanSentAt;
      const tgl = dt.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
      const jam = dt.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit'
      });
      return `${tgl} pk ${jam} WITA`;
    } catch {
      return cleanSentAt;
    }
  };

  const formatSentDateOnly = (sentAt?: string, _fallbackTimestamp?: string) => {
    const cleanSentAt = sanitizeSentAt(sentAt);
    if (!cleanSentAt) return '-';
    try {
      const dt = parseFlexibleDate(cleanSentAt);
      if (!dt) return cleanSentAt;
      return dt.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
    } catch {
      return cleanSentAt;
    }
  };

  const daysUntil = (d: string) => {
    if (!d) return 0;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return 0;
    dt.setHours(0, 0, 0, 0);
    return Math.ceil((dt.getTime() - now.getTime()) / 86400000);
  };

  const getWaktuGreeting = () => {
    const hr = new Date().getHours();
    if (hr >= 4 && hr < 11) return 'Pagi';
    if (hr >= 11 && hr < 15) return 'Siang';
    if (hr >= 15 && hr < 18) return 'Sore';
    return 'Malam';
  };

  const generateRandomId = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const applySpintax = (text: string) => {
    let spun = text;
    const regex = /\{([^{}]+)\}/;
    while (regex.test(spun)) {
      spun = spun.replace(regex, (match, choicesGroup) => {
        const choices = choicesGroup.split('|');
        const randomIndex = Math.floor(Math.random() * choices.length);
        return choices[randomIndex];
      });
    }
    return spun;
  };

  const formatMessage = useCallback((item: TaxPayer, isPreview = false) => {
    let msg = template
      .replace(/\[Nama\]/g, item.nama)
      .replace(/\[Nopol\]/g, item.nopol)
      .replace(/\[Tanggal\]/g, formatDate(item.jatuh_tempo))
      .replace(/\[Waktu\]/g, getWaktuGreeting())
      .replace(/\[IdAcak\]/g, generateRandomId());
    
    msg = applySpintax(msg);

    if (useAntiBan) {
      msg += `\n\n[Ref: #${generateRandomId()}]`;
    }

    return msg;
  }, [template, useAntiBan]);

  const previewMessage = useMemo(() => {
    const dummy: TaxPayer = {
      nama: 'Bpk/Ibu I Wayan Sudiana',
      nopol: 'DK 1234 AB',
      jatuh_tempo: '2025-08-15',
      no_wa: '628123456789',
      status: 'pending',
      sent_at: '',
      timestamp: ''
    };
    return formatMessage(dummy, true);
  }, [template, useAntiBan, previewTrigger, formatMessage]);

  const normalizeData = (data: any[]): TaxPayer[] => {
    if (!Array.isArray(data)) return [];
    const realLogs = loadRealSentLogs();
    return data.map(item => {
      // Handle data from Google Sheet or manual input
      let nopol = String(item.nopol || '').toUpperCase().trim();
      let nama = String(item.nama || '').trim();
      let rawTempo = String(item.jatuh_tempo || '').trim();
      
      let jatutempo = '';
      if (rawTempo) {
        // Handle common formats from sheets
        let dt = new Date(rawTempo);
        
        // If JS Date fails, try local formats DD-MM-YYYY or DD/MM/YYYY
        if (isNaN(dt.getTime())) {
          const parts = rawTempo.split(/[-/]/);
          if (parts.length === 3) {
            // Check if year is first or last
            if (parts[0].length === 4) { // YYYY-MM-DD
              dt = new Date(`${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`);
            } else if (parts[2].length === 4) { // DD-MM-YYYY
              dt = new Date(`${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`);
            }
          }
        }

        if (!isNaN(dt.getTime())) {
          jatutempo = dt.toISOString().split('T')[0];
        } else {
          jatutempo = rawTempo; // Fallback, though filters might struggle
        }
      }

      let cleanSentAt = sanitizeSentAt(item.sent_at ?? item.tanggal_wa ?? item.tgl_kirim ?? item.waktu_kirim);

      // Guard against legacy syncs that copied row timestamp directly into sent_at
      if (cleanSentAt && item.timestamp && !realLogs[nopol] && !INITIAL_SAMPLE_SENT_AT.has(`${nopol}|${cleanSentAt}`)) {
        const sDt = parseFlexibleDate(cleanSentAt);
        const tDt = parseFlexibleDate(String(item.timestamp));
        if (sDt && tDt && Math.abs(sDt.getTime() - tDt.getTime()) < 5000) {
          cleanSentAt = '';
        }
      }

      const recordedSentAt = realLogs[nopol] || '';
      const isSent =
        isSentStatusValue(item.status) ||
        Boolean(cleanSentAt) ||
        Boolean(recordedSentAt);

      const finalSentAt = isSent ? (cleanSentAt || recordedSentAt || '') : '';

      return {
        nopol,
        nama,
        jatuh_tempo: jatutempo,
        no_wa: formatWA(String(item.no_wa || '')),
        status: isSent ? ('sent' as const) : ('pending' as const),
        sent_at: finalSentAt,
        timestamp: item.timestamp || new Date().toISOString()
      };
    }).filter(d => d.nopol && d.nama); // Filter out empty entries
  };

  const formatWA = (num: string) => {
    let clean = num.replace(/\D/g, '');
    if (clean.startsWith('0')) clean = '62' + clean.slice(1);
    if (!clean.startsWith('62')) clean = '62' + clean;
    return clean;
  };

  // --- Core Functions ---
  const loadFromGoogleSheet = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${GOOGLE_SHEET_URL}?action=getData`);
      const result = await response.json();
      if (result.status === 'success' && result.data) {
        const cleaned = normalizeData(result.data);
        setAllData(cleaned);
        showToast(`✅ ${cleaned.length} data berhasil dimuat!`);
      }
    } catch (error) {
      console.error('Error loading from GS:', error);
      showToast('Gagal terhubung ke Google Sheet. Menggunakan data lokal.', 'warn');
    } finally {
      setLoading(false);
    }
  };

  const syncToGoogleSheet = async (dataToSync = allData) => {
    if (dataToSync.length === 0) {
      showToast('Tidak ada data untuk disinkronkan', 'warn');
      return;
    }
    setLoading(true);
    try {
      await fetch(GOOGLE_SHEET_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'syncData', data: dataToSync, timestamp: new Date().toISOString() })
      });
      showToast('✅ Data sedang disinkronkan ke Google Sheet!');
    } catch (error) {
      showToast('Gagal menyinkronkan data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddData = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const nopol = (formData.get('nopol') as string).toUpperCase();
    
    if (allData.some(d => d.nopol === nopol)) {
      showToast('No. Polisi sudah ada!', 'error');
      return;
    }

    const newData: TaxPayer = {
      nopol,
      nama: formData.get('nama') as string,
      jatuh_tempo: formData.get('tempo') as string,
      no_wa: formatWA(formData.get('wa') as string),
      status: 'pending',
      sent_at: '',
      timestamp: new Date().toISOString()
    };

    setAllData(prev => [...prev, newData]);
    e.currentTarget.reset();
    showToast('✅ Data berhasil ditambahkan!');
    syncToGoogleSheet([...allData, newData]);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const nopol = deleteTarget.nopol;
    setAllData(prev => prev.filter(d => d.nopol !== nopol));
    setDeleteTarget(null);
    showToast('✅ Data telah dihapus');
    
    // Sync deletion
    try {
      await fetch(GOOGLE_SHEET_URL, {
        method: 'POST', mode: 'no-cors',
        body: JSON.stringify({ action: 'deleteData', nopol, timestamp: new Date().toISOString() })
      });
    } catch (e) {}
  };

  const handleSaveEdit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editTarget) return;
    const formData = new FormData(e.currentTarget);
    const updated: TaxPayer = {
      ...editTarget,
      nopol: (formData.get('nopol') as string).toUpperCase(),
      nama: formData.get('nama') as string,
      jatuh_tempo: formData.get('tempo') as string,
      no_wa: formatWA(formData.get('wa') as string)
    };

    setAllData(prev => prev.map(d => d.nopol === editTarget.nopol ? updated : d));
    setEditTarget(null);
    showToast('✅ Perubahan disimpan');
    syncToGoogleSheet(allData.map(d => d.nopol === editTarget.nopol ? updated : d));
  };

  const sendWA = async (item: TaxPayer) => {
    const msg = formatMessage(item);
    
    if (sendingMethod === 'wa_web') {
      const url = `https://wa.me/${item.no_wa}?text=${encodeURIComponent(msg)}`;
      window.open(url, '_blank');

      const nowIso = new Date().toISOString();
      const updated = { ...item, status: 'sent' as const, sent_at: nowIso };
      recordRealSentLogs([item.nopol], nowIso);
      setAllData(prev => prev.map(d => d.nopol === item.nopol ? updated : d));
      syncToGoogleSheet(allData.map(d => d.nopol === item.nopol ? updated : d));
      showToast('📱 Membuka WhatsApp Web...');
    } else if (sendingMethod === 'device') {
      if (waDeviceStatus.status !== 'connected') {
        showToast('Perangkat WhatsApp belum terhubung. Silakan scan barcode di menu Perangkat.', 'warn');
        setCurrentTab('perangkat');
        return;
      }
      showToast('📤 Mengirim pesan via Perangkat Tertaut...', 'info');
      try {
        const res = await fetch('/api/wa-device/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: item.no_wa, message: msg })
        });
        const data = await res.json();
        if (data.success) {
          const nowIso = new Date().toISOString();
          const updated = { ...item, status: 'sent' as const, sent_at: nowIso };
          recordRealSentLogs([item.nopol], nowIso);
          setAllData(prev => prev.map(d => d.nopol === item.nopol ? updated : d));
          syncToGoogleSheet(allData.map(d => d.nopol === item.nopol ? updated : d));
          showToast(`✅ Pesan berhasil dikirim ke ${item.nama}!`);
        } else {
          showToast(`❌ Gagal: ${data.error}`, 'error');
        }
      } catch (err: any) {
        showToast(`❌ Terjadi kesalahan: ${err.message || err}`, 'error');
      }
    } else {
      showToast('📤 Mengirim pesan via WhatsApp Cloud API...', 'info');
      try {
        const res = await fetch('/api/send-whatsapp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: item.no_wa, message: msg })
        });
        const data = await res.json();
        if (data.success) {
          const nowIso = new Date().toISOString();
          const updated = { ...item, status: 'sent' as const, sent_at: nowIso };
          recordRealSentLogs([item.nopol], nowIso);
          setAllData(prev => prev.map(d => d.nopol === item.nopol ? updated : d));
          syncToGoogleSheet(allData.map(d => d.nopol === item.nopol ? updated : d));
          showToast(`✅ Pesan berhasil dikirim ke ${item.nama}!`);
        } else {
          showToast(`❌ Gagal: ${data.error}`, 'error');
        }
      } catch (err: any) {
        showToast(`❌ Terjadi kesalahan: ${err.message || err}`, 'error');
      }
    }
  };

  const sendBlastAll = async () => {
    const list = filteredBlastData.filter(d => d.status === 'pending');
    if (list.length === 0) {
      showToast('Tidak ada data pending untuk dikirim', 'info');
      return;
    }

    if (sendingMethod === 'wa_web') {
      list.forEach(item => {
        const msg = formatMessage(item);
        const url = `https://wa.me/${item.no_wa}?text=${encodeURIComponent(msg)}`;
        window.open(url, '_blank');
      });

      const now = new Date().toISOString();
      recordRealSentLogs(list.map(l => l.nopol), now);
      const newData = allData.map(d => {
        if (list.some(l => l.nopol === d.nopol)) {
          return { ...d, status: 'sent' as const, sent_at: now };
        }
        return d;
      });
      setAllData(newData);
      syncToGoogleSheet(newData);
      showToast(`📤 Membuka ${list.length} chat WhatsApp...`);
    } else {
      if (sendingMethod === 'device' && waDeviceStatus.status !== 'connected') {
        showToast('Perangkat WhatsApp belum terhubung. Silakan scan barcode di menu Perangkat.', 'warn');
        setCurrentTab('perangkat');
        return;
      }

      const endpoint = sendingMethod === 'device' ? '/api/wa-device/send' : '/api/send-whatsapp';
      setBlastProgress({ total: list.length, sent: 0, active: true, currentName: '', errors: [] });
      
      let sentCount = 0;
      let updatedData = [...allData];
      const errorsList: string[] = [];

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        setBlastProgress(prev => prev ? { ...prev, currentName: item.nama } : null);
        const msg = formatMessage(item);

        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ to: item.no_wa, message: msg })
          });
          const resData = await res.json();
          if (resData.success) {
            sentCount++;
            const now = new Date().toISOString();
            recordRealSentLogs([item.nopol], now);
            updatedData = updatedData.map(d => d.nopol === item.nopol ? { ...d, status: 'sent' as const, sent_at: now } : d);
            setAllData(updatedData);
            setBlastProgress(prev => prev ? { ...prev, sent: sentCount } : null);
          } else {
            errorsList.push(`${item.nama} (${item.nopol}): ${resData.error}`);
          }
        } catch (err: any) {
          errorsList.push(`${item.nama} (${item.nopol}): ${err.message || err}`);
        }

        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      syncToGoogleSheet(updatedData);
      setBlastProgress(prev => prev ? { ...prev, active: false, errors: errorsList } : null);
      
      if (sentCount === list.length) {
        showToast(`✅ Blast selesai! Berhasil mengirim ${sentCount} pesan.`);
      } else {
        showToast(`⚠️ Blast selesai. Terkirim: ${sentCount}/${list.length}.`, 'warn');
      }
    }
  };

  // --- Helpers for Date & Stats ---
  const isSentToday = useCallback((item: TaxPayer) => {
    const d = getSentDate(item);
    if (!d) return false;
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  }, []);

  const formatSentTime = (dateStr?: string) => {
    if (!dateStr) return 'Hari ini';
    try {
      const dt = parseFlexibleDate(dateStr);
      if (!dt) return 'Hari ini';
      return dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WITA';
    } catch {
      return 'Hari ini';
    }
  };

  // --- Computed Data ---
  const stats = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const monthNames = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    const total = allData.length;
    const sentItems = allData.filter(d => d.status === 'sent');
    const sent = sentItems.length;
    const sentWithDate = sentItems.filter(d => getSentDate(d) !== null).length;
    const sentWithoutDate = sent - sentWithDate;
    const sentTodayList = sentItems.filter(d => isSentToday(d));
    const sentToday = sentTodayList.length;

    const sentThisMonthList = sentItems.filter(d => isSentInMonth(d, curYear, curMonth));
    const sentThisMonth = sentThisMonthList.length;

    const availableDashYears = getAvailableReportYears(allData);

    // Monthly breakdown for selectedDashYear using shared sentStats helper
    const monthlyCountsInYear = monthNames.map((label, idx) => {
      const sorted = sentItems
        .filter(d => isSentInMonth(d, selectedDashYear, idx))
        .sort((a, b) => {
          const da = getSentDate(a)?.getTime() || 0;
          const db = getSentDate(b)?.getTime() || 0;
          return db - da;
        });
      return {
        monthIndex: idx,
        label,
        shortLabel: shortMonths[idx],
        count: sorted.length,
        items: sorted,
        isCurrentMonth: selectedDashYear === curYear && idx === curMonth
      };
    });

    const yearSentTotal = monthlyCountsInYear.reduce((acc, m) => acc + m.count, 0);
    const maxMonthlyInYear = Math.max(1, ...monthlyCountsInYear.map(m => m.count));
    const selectedMonthData = monthlyCountsInYear[selectedDashMonth] || monthlyCountsInYear[0];

    const pending = total - sent;
    const dueSoon = allData.filter(d => {
      const dd = daysUntil(d.jatuh_tempo);
      return dd >= 0 && dd <= 7;
    });
    const overdue = allData.filter(d => daysUntil(d.jatuh_tempo) < 0);
    const percent = total > 0 ? Math.round((sent / total) * 100) : 0;

    return {
      total,
      sent,
      sentWithDate,
      sentWithoutDate,
      sentToday,
      sentTodayList,
      sentThisMonth,
      sentThisMonthList,
      currentMonthLabel: `${monthNames[curMonth]} ${curYear}`,
      currentMonthShort: `${shortMonths[curMonth]} ${curYear}`,
      availableDashYears,
      monthlyCountsInYear,
      yearSentTotal,
      maxMonthlyInYear,
      selectedMonthData,
      pending,
      dueSoon,
      overdue,
      percent
    };
  }, [allData, isSentToday, selectedDashYear, selectedDashMonth]);

  const filteredTableData = useMemo(() => {
    let data = [...allData];
    if (filterFrom) data = data.filter(d => d.jatuh_tempo && d.jatuh_tempo >= filterFrom);
    if (filterTo) data = data.filter(d => d.jatuh_tempo && d.jatuh_tempo <= filterTo);
    
    if (filterName) {
      const q = filterName.toLowerCase().trim();
      const terms = q.split(/\s+/).filter(t => t.length > 0);
      const normalizedQ = q.replace(/[^a-z0-9]/g, '');
      
      data = data.filter(d => {
        const name = (d.nama || '').toLowerCase();
        const nopol = (d.nopol || '').toLowerCase();
        const normalizedNopol = nopol.replace(/[^a-z0-9]/g, '');
        
        // Match all terms or normalized string
        const matchesTerms = terms.length > 0 && terms.every(t => name.includes(t) || nopol.includes(t));
        const normalizedMatch = normalizedQ && normalizedNopol.includes(normalizedQ);
        
        return matchesTerms || normalizedMatch;
      });
    }
    return data.sort((a, b) => a.jatuh_tempo.localeCompare(b.jatuh_tempo));
  }, [allData, filterFrom, filterTo, filterName]);

  const filteredBlastData = useMemo(() => {
    let data = [...allData];
    
    // Day-based filter (exclusive of month filter usually preferred but here we combine)
    if (blastFilterDays !== 'all') {
      const days = parseInt(blastFilterDays);
      data = data.filter(d => {
        const dd = daysUntil(d.jatuh_tempo);
        return dd >= 0 && dd <= days;
      });
    }

    // Month filter - use string split for reliability
    if (blastFilterMonth !== 'all') {
      const monthIndex = parseInt(blastFilterMonth); // 0-11
      const monthStr = (monthIndex + 1).toString().padStart(2, '0'); // "01"-"12"
      data = data.filter(d => {
        if (!d.jatuh_tempo || d.jatuh_tempo.length < 7) return false;
        // Format YYYY-MM-DD
        const [y, m] = d.jatuh_tempo.split('-');
        return m === monthStr;
      });
    }

    // Status filter
    if (blastFilterStatus !== 'all') {
      data = data.filter(d => d.status === blastFilterStatus);
    }

    // Search filter - more flexible matching
    if (blastFilterSearch) {
      const q = blastFilterSearch.toLowerCase().trim();
      const terms = q.split(/\s+/).filter(t => t.length > 0);
      const normalizedQ = q.replace(/[^a-z0-9]/g, '');
      
      data = data.filter(d => {
        const name = (d.nama || '').toLowerCase();
        const nopol = (d.nopol || '').toLowerCase();
        const normalizedNopol = nopol.replace(/[^a-z0-9]/g, '');
        
        const matchesTerms = terms.length > 0 && terms.every(t => name.includes(t) || nopol.includes(t));
        const normalizedMatch = normalizedQ && normalizedNopol.includes(normalizedQ);
        
        return matchesTerms || normalizedMatch;
      });
    }
    
    return data.sort((a, b) => a.jatuh_tempo.localeCompare(b.jatuh_tempo));
  }, [allData, blastFilterDays, blastFilterStatus, blastFilterMonth, blastFilterSearch]);

  // --- Export/Backup ---
  const exportCSV = () => {
    const headers = ['No. Polisi', 'Nama', 'Jatuh Tempo', 'No. WhatsApp', 'Status Pesan', 'Keterangan Riwayat WA'];
    const rows = filteredTableData.map(d => [
      `"${d.nopol}"`,
      `"${d.nama}"`,
      `"${d.jatuh_tempo}"`,
      `"${d.no_wa}"`,
      `"${d.status === 'sent' ? 'Terkirim' : 'Tertunda'}"`,
      `"${d.status === 'sent' ? `Sudah di-WA pada ${formatSentDateTimeFull(d.sent_at, d.timestamp)}` : 'Belum pernah di-WA'}"`
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `samsat_data_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    showToast('📊 CSV berhasil diekspor');
  };

  const handleBackup = () => {
    const backup: AppBackup = {
      version: '1.0',
      date: new Date().toISOString(),
      data: allData,
      template
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `samsat_backup_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    showToast('💾 Backup berhasil');
  };

  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const backup = JSON.parse(event.target?.result as string) as AppBackup;
        if (backup.data && Array.isArray(backup.data)) {
          const cleaned = normalizeData(backup.data);
          setAllData(cleaned);
          if (backup.template) setTemplate(backup.template);
          showToast(`✅ Restore berhasil! ${cleaned.length} data dimuat.`);
          syncToGoogleSheet(cleaned);
        }
      } catch (err) {
        showToast('Format file backup tidak valid', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const rawData = JSON.parse(event.target?.result as string);
        const items = Array.isArray(rawData) ? rawData : (rawData.data || []);
        if (!Array.isArray(items)) {
          showToast('Format file JSON tidak dikenal', 'error');
          return;
        }
        
        const cleaned = normalizeData(items);
        if (cleaned.length === 0) {
          showToast('Tidak ada data valid yang ditemukan', 'warn');
          return;
        }

        setAllData(prev => {
          const existingNopols = new Set(prev.map(d => d.nopol));
          const newEntries = cleaned.filter(d => !existingNopols.has(d.nopol));
          
          if (newEntries.length === 0) {
            showToast('Semua data sudah ada di sistem', 'info');
            return prev;
          }

          const result = [...prev, ...newEntries];
          syncToGoogleSheet(result);
          showToast(`✅ Berhasil mengimpor ${newEntries.length} data baru!`);
          return result;
        });
      } catch (err) {
        showToast('Gagal membaca file JSON', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginForm.username === 'admin' && loginForm.password === '123') {
      setIsAuthenticated(true);
      setUserRole('admin');
      localStorage.setItem('samsat_auth', 'true');
      localStorage.setItem('samsat_role', 'admin');
      showToast('✅ Login berhasil! Selamat datang Admin.');
    } else if (loginForm.username === 'user' && loginForm.password === '123') {
      setIsAuthenticated(true);
      setUserRole('user');
      localStorage.setItem('samsat_auth', 'true');
      localStorage.setItem('samsat_role', 'user');
      setCurrentTab('dashboard'); // Ensure they start on dashboard
      showToast('✅ Login berhasil! Selamat datang User.');
    } else {
      setLoginError('ID atau Password salah. Silakan coba lagi.');
      showToast('❌ Login gagal', 'error');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setUserRole('user');
    localStorage.removeItem('samsat_auth');
    localStorage.removeItem('samsat_role');
    showToast('🚪 Anda telah keluar sistem');
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-6 font-sans relative overflow-hidden">
        {/* Abstract Background Elements */}
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-400/10 rounded-full blur-[120px]" />
        
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md relative z-10"
        >
          <div className="bg-white rounded-3xl shadow-2xl p-8 border border-slate-100">
            <div className="text-center mb-10">
              <div className="w-20 h-20 bg-blue-600 rounded-2xl flex items-center justify-center text-white text-3xl font-bold shadow-xl shadow-blue-600/30 mx-auto mb-6 transform -rotate-3">
                S
              </div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">SAMSAT BANGLI</h1>
              <p className="text-sm font-bold text-slate-400 uppercase tracking-widest mt-2">Sistem Notifikasi Terpadu</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-6">
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest ml-1">Nama Pengguna (ID)</label>
                <div className="relative">
                  <input 
                    type="text" 
                    required
                    value={loginForm.username}
                    onChange={e => setLoginForm(prev => ({ ...prev, username: e.target.value }))}
                    placeholder="Masukkan ID"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 text-sm font-medium focus:bg-white focus:border-blue-600 outline-none transition-all"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest ml-1">Kata Sandi</label>
                <div className="relative">
                  <input 
                    type="password" 
                    required
                    value={loginForm.password}
                    onChange={e => setLoginForm(prev => ({ ...prev, password: e.target.value }))}
                    placeholder="Masukkan Password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-5 py-3 text-sm font-medium focus:bg-white focus:border-blue-600 outline-none transition-all"
                  />
                </div>
              </div>

              {loginError && (
                <motion.div 
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="p-3 bg-rose-50 text-rose-600 text-xs font-bold rounded-lg border border-rose-100 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4" /> {loginError}
                </motion.div>
              )}

              <button 
                type="submit"
                className="w-full bg-blue-600 text-white font-bold py-4 rounded-xl shadow-lg shadow-blue-600/20 hover:bg-blue-700 active:scale-[0.98] transition-all uppercase tracking-widest text-xs"
              >
                Masuk Ke Sistem
              </button>
            </form>

            <div className="mt-10 pt-8 border-t border-slate-50 text-center">
              <p className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">Digital Governance Solution • Kabupaten Bangli</p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="app-shell flex h-screen bg-slate-50 font-sans overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white">
      {/* Sidebar */}
      <nav className="w-64 bg-white flex flex-col flex-shrink-0 z-40 border-r border-slate-200 print:hidden">
        <div className="p-8 border-b border-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-lg shadow-blue-600/20">S</div>
            <div className="flex flex-col">
              <span className="text-lg font-bold tracking-tight text-slate-900 leading-none">SAMSAT</span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Kabupaten Bangli</span>
            </div>
          </div>
        </div>
        
        <div className="px-4 py-6 space-y-1 flex-1">
          {[
            { id: 'dashboard' as TabType, icon: LayoutDashboard, label: 'Dashboard' },
            { id: 'perangkat' as TabType, icon: Smartphone, label: 'Perangkat' },
            { id: 'data' as TabType, icon: Database, label: 'Basis Data' },
            { id: 'blast' as TabType, icon: MessageCircle, label: 'Kirim Pesan', adminOnly: true },
            { id: 'template' as TabType, icon: FileText, label: 'Format Pesan', adminOnly: true },
            { id: 'laporan' as TabType, icon: FileSpreadsheet, label: 'Laporan' },
            { id: 'statistik' as TabType, icon: BarChart2, label: 'Statistik' },
          ].filter(item => !item.adminOnly || userRole === 'admin').map((item) => (
            <button
              key={item.id}
              onClick={() => setCurrentTab(item.id)}
              className={`sidebar-link w-full flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${
                currentTab === item.id 
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/10 active:scale-95' 
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 whitespace-nowrap">
                <item.icon className={`w-5 h-5 ${currentTab === item.id ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'perangkat' && waDeviceStatus.status === 'connected' && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap ${
                  currentTab === 'perangkat' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
                }`}>
                  Aktif
                </span>
              )}
            </button>
          ))}
        </div>
        
        <div className="p-6">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Status Sistem</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed font-medium">Terhubung dengan server pusat secara real-time.</p>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="app-content flex-1 flex flex-col min-w-0 overflow-hidden relative print:block print:overflow-visible print:static">
        {/* Toast Notification Container */}
        <div className="fixed top-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none print:hidden">
          <AnimatePresence>
            {toasts.map(t => (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className={`px-4 py-3 rounded-lg shadow-xl text-sm font-semibold text-white flex items-center gap-3 pointer-events-auto ${
                  t.type === 'error' ? 'bg-rose-600' : t.type === 'warn' ? 'bg-amber-500' : t.type === 'info' ? 'bg-blue-600' : 'bg-emerald-600'
                }`}
              >
                {t.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <Info className="w-4 h-4" />}
                {t.msg}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Top Header */}
        <header className="app-topbar h-20 bg-white border-b border-slate-200 px-8 flex items-center justify-between flex-shrink-0 relative z-30 print:hidden">
          <div className="flex items-center gap-6">
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {currentTab === 'dashboard'
                ? 'Ringkasan Laporan'
                : currentTab === 'perangkat'
                ? 'Perangkat WhatsApp'
                : currentTab === 'data'
                ? 'Basis Data Wajib Pajak'
                : currentTab === 'blast'
                ? 'Automasi Pengiriman'
                : currentTab === 'template'
                ? 'Konfigurasi Pesan'
                : currentTab === 'laporan'
                ? 'Laporan Status & Distribusi Pajak'
                : 'Analisis Statistik'}
            </h1>
            <div className="w-px h-6 bg-slate-200" />
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Aplikasi Samsat v2.4</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 rounded-lg border border-slate-100 text-xs font-semibold text-slate-500">
              <Database className="w-3.5 h-3.5 text-blue-600" />
              <span>{allData.length} Wajib Pajak</span>
            </div>

            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-indigo-50/80 rounded-lg border border-indigo-100 text-xs font-semibold text-indigo-700 whitespace-nowrap">
              <Send className="w-3.5 h-3.5 text-indigo-600" />
              <span className="tabular-nums">{stats.sentToday} Hari Ini</span>
            </div>

            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-teal-50/80 rounded-lg border border-teal-100 text-xs font-semibold text-teal-700 whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-teal-600" />
              <span className="tabular-nums">{stats.sentThisMonth} Bulan Ini</span>
            </div>
            
            <button 
              onClick={loadFromGoogleSheet}
              className="w-10 h-10 bg-white flex items-center justify-center text-slate-400 hover:text-blue-600 hover:bg-slate-50 rounded-lg border border-slate-200 transition-all shadow-sm"
              title="Perbarui Data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <div className="w-px h-8 bg-slate-200 mx-1" />
            
            <button 
              onClick={handleLogout}
              className="px-4 py-2 bg-slate-50 text-slate-600 rounded-lg text-xs font-bold hover:bg-rose-50 hover:text-rose-600 transition-all border border-slate-200 flex items-center gap-2"
            >
              Keluar
            </button>
          </div>
        </header>

        <main className="app-main flex-1 p-8 overflow-auto relative z-10 print:block print:p-0 print:overflow-visible print:static">
        <AnimatePresence mode="wait">
          {currentTab === 'dashboard' && (
            <motion.div 
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-8"
            >
              {/* Quick Actions Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight">Kendalikan Data Anda</h2>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Gunakan fitur import/export untuk kecepatan input</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button 
                    onClick={() => { setReportMode('monthly'); setCurrentTab('laporan'); }}
                    className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-600/20 active:scale-95 whitespace-nowrap"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Buat Laporan Bulanan</span>
                  </button>
                  <button 
                    onClick={() => { setReportMode('executive'); setCurrentTab('laporan'); }}
                    className="flex items-center gap-2 px-4 py-2.5 bg-indigo-50 text-indigo-700 border border-indigo-200/80 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-all active:scale-95 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                    <span>Laporan Resmi</span>
                  </button>
                  <label className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-all cursor-pointer shadow-lg shadow-blue-600/20 active:scale-95 group whitespace-nowrap">
                    <Upload className="w-4 h-4 group-hover:-translate-y-0.5 transition-transform" />
                    <span>Import JSON</span>
                    <input type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
                  </label>
                  <button 
                    onClick={exportCSV}
                    className="flex items-center gap-2 px-5 py-2.5 bg-white text-slate-600 border border-slate-200 rounded-xl text-xs font-bold hover:bg-slate-50 transition-all active:scale-95 group whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
                    <span>Ekspor CSV</span>
                  </button>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  { label: 'Total Wajib Pajak', val: stats.total, color: 'text-blue-600', icon: Database, bg: 'bg-blue-50 text-blue-600', badge: 'Basis Data', sub: '' },
                  { label: 'Terkirim Hari Ini', val: stats.sentToday, color: 'text-indigo-600', icon: Send, bg: 'bg-indigo-50 text-indigo-600', badge: 'Hari Ini', sub: '' },
                  { label: 'Terkirim Bulan Ini', val: stats.sentThisMonth, color: 'text-teal-600', icon: Calendar, bg: 'bg-teal-50 text-teal-600', badge: stats.currentMonthShort, sub: '' },
                  {
                    label: 'Total Terkirim',
                    val: stats.sent,
                    color: 'text-emerald-600',
                    icon: CheckCircle,
                    bg: 'bg-emerald-50 text-emerald-600',
                    badge: `${stats.percent}%`,
                    sub: stats.sentWithoutDate > 0 ? `${stats.sentWithDate} bertanggal · ${stats.sentWithoutDate} lama` : ''
                  },
                  { label: 'Menunggu Antrian', val: stats.pending, color: 'text-amber-600', icon: Clock, bg: 'bg-amber-50 text-amber-600', badge: 'Antrian', sub: '' },
                  { label: 'Hampir Jatuh Tempo', val: stats.dueSoon.length, color: 'text-rose-600', icon: AlertCircle, bg: 'bg-rose-50 text-rose-600', badge: '≤ 7 Hari', sub: '' },
                ].map((s, i) => (
                  <div key={i} className="elegant-card p-5 flex flex-col justify-between hover:border-slate-300 transition-all">
                    <div className="flex items-center justify-between mb-4 gap-2">
                      <div className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${s.bg}`}>
                         <s.icon className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-100 uppercase tracking-wider whitespace-nowrap">{s.badge}</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">{s.label}</p>
                      <h2 className={`text-3xl font-bold ${s.color} tracking-tight tabular-nums`}>{s.val}</h2>
                      {s.sub && (
                        <p className="text-[10px] font-semibold text-slate-400 mt-1 leading-tight">{s.sub}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Pesan Terkirim Hari Ini */}
                <div className="elegant-card flex flex-col overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-50 rounded-lg flex items-center justify-center">
                        <Send className="w-5 h-5 text-indigo-600" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm tracking-tight uppercase">Pesan Terkirim Hari Ini</h3>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Aktivitas WhatsApp Terakhir</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-100">{stats.sentToday} Terkirim</span>
                  </div>
                  <div className="p-6 space-y-4 max-h-[400px] overflow-auto custom-scrollbar bg-slate-50/10">
                    {stats.sentTodayList.length === 0 ? (
                      <div className="text-center py-20 text-slate-300 flex flex-col items-center gap-3">
                         <Send className="w-10 h-10 opacity-20" />
                         <span className="text-xs font-bold uppercase tracking-widest opacity-50 italic">Belum ada pesan terkirim hari ini</span>
                      </div>
                    ) : stats.sentTodayList.map((d, idx) => (
                      <div key={`today-${d.nopol}-${d.sent_at || idx}-${idx}`} className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white shadow-sm hover:border-indigo-200 transition-all group">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center font-bold text-indigo-600 text-xs border border-indigo-100 flex-shrink-0">
                            {d.nopol.slice(0, 2)}
                          </div>
                          <div className="min-w-0 truncate">
                            <p className="text-sm font-bold text-slate-900 tracking-tight truncate">{d.nopol}</p>
                            <p className="text-[10px] font-medium text-slate-400 uppercase tracking-widest mt-0.5 truncate">{d.nama}</p>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0 ml-2">
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 flex items-center gap-1.5">
                            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" /> {formatSentDateTimeFull(d.sent_at, d.timestamp)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 bg-white border-t border-slate-100 text-center">
                    {userRole === 'admin' ? (
                      <button onClick={() => setCurrentTab('blast')} className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] hover:text-indigo-600 transition-all">Buka Automasi Pengiriman</button>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-300 uppercase tracking-[0.2em]">Log Notifikasi Hari Ini</span>
                    )}
                  </div>
                </div>

                {/* Tunggakan Pajak */}
                <div className="elegant-card flex flex-col overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-rose-50 rounded-lg flex items-center justify-center">
                        <AlertTriangle className="w-5 h-5 text-rose-600" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm tracking-tight uppercase">Daftar Tunggakan Pajak</h3>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Berpengaruh pada kepatuhan pajak</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-rose-600 bg-white px-3 py-1.5 rounded-lg border border-rose-100">{stats.overdue.length} Data</span>
                  </div>
                  <div className="p-6 space-y-4 max-h-[400px] overflow-auto custom-scrollbar bg-slate-50/10">
                    {stats.overdue.length === 0 ? (
                      <div className="text-center py-20 text-slate-300 flex flex-col items-center gap-3">
                         <CheckCircle className="w-10 h-10 opacity-20" />
                         <span className="text-xs font-bold uppercase tracking-widest opacity-50 italic">Tidak ada tunggakan pajak terdeteksi</span>
                      </div>
                    ) : stats.overdue.map((d, idx) => (
                      <div key={`overdue-${d.nopol}-${d.jatuh_tempo || ''}-${idx}`} className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white shadow-sm hover:border-blue-200 transition-all group">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-lg bg-slate-50 flex items-center justify-center font-bold text-slate-400 text-xs border border-slate-100">
                            {d.nopol.slice(0, 2)}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900 tracking-tight">{d.nopol}</p>
                            <p className="text-[10px] font-medium text-slate-400 uppercase tracking-widest mt-0.5">{d.nama}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-md border border-rose-100">+{Math.abs(daysUntil(d.jatuh_tempo))} Hari</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 bg-white border-t border-slate-100 text-center">
                    <button onClick={() => setCurrentTab('data')} className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] hover:text-blue-600 transition-all">Lihat Seluruh Basis Data</button>
                  </div>
                </div>

                {/* Segera Jatuh Tempo */}
                <div className="elegant-card flex flex-col overflow-hidden">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-white">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center">
                        <Clock className="w-5 h-5 text-amber-600" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm tracking-tight uppercase">Mendekati Jatuh Tempo</h3>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Periode 7 Hari Ke Depan</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-amber-600 bg-white px-3 py-1.5 rounded-lg border border-amber-100">{stats.dueSoon.length} Data</span>
                  </div>
                  <div className="p-6 space-y-4 max-h-[400px] overflow-auto custom-scrollbar bg-slate-50/10">
                    {stats.dueSoon.length === 0 ? (
                      <div className="text-center py-20 text-slate-300 flex flex-col items-center gap-3">
                         <Shield className="w-10 h-10 opacity-20" />
                         <span className="text-xs font-bold uppercase tracking-widest opacity-50 italic">Belum ada jatuh tempo terdekat</span>
                      </div>
                    ) : stats.dueSoon.map((d, idx) => (
                      <div key={`duesoon-${d.nopol}-${d.jatuh_tempo || ''}-${idx}`} className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white shadow-sm hover:border-blue-200 transition-all group">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-lg bg-slate-50 flex items-center justify-center font-bold text-slate-400 text-xs border border-slate-100">
                             {d.nopol.slice(0, 2)}
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900 tracking-tight">{d.nopol}</p>
                            <p className="text-[10px] font-medium text-slate-400 uppercase tracking-widest mt-0.5">{d.nama}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[10px] font-bold text-amber-600 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-100">Sisa {daysUntil(d.jatuh_tempo)} Hari</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="p-4 bg-white border-t border-slate-100 text-center">
                    {userRole === 'admin' ? (
                      <button onClick={() => setCurrentTab('blast')} className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.2em] hover:text-blue-600 transition-all">Buka Menu Pengiriman</button>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-300 uppercase tracking-[0.2em]">Samsat Bangli Digital</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Pesan Terkirim Per Bulan */}
              <div className="elegant-card overflow-hidden">
                <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-teal-50 rounded-lg flex items-center justify-center shrink-0">
                      <Calendar className="w-5 h-5 text-teal-600" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm tracking-tight uppercase">
                        Pesan Terkirim Per Bulan
                      </h3>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5 tabular-nums">
                        Bulan Ini ({stats.currentMonthLabel}): {stats.sentThisMonth} Terkirim · Tahun {selectedDashYear}: {stats.yearSentTotal} Terkirim
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Tahun</span>
                      <select
                        value={selectedDashYear}
                        onChange={e => setSelectedDashYear(Number(e.target.value))}
                        className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer tabular-nums"
                      >
                        {stats.availableDashYears.map(yr => (
                          <option key={yr} value={yr}>{yr}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      onClick={() => {
                        setReportMode('monthly');
                        setCurrentTab('laporan');
                      }}
                      className="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Laporan {stats.selectedMonthData.label} {selectedDashYear}</span>
                    </button>
                  </div>
                </div>

                {stats.sentWithoutDate > 0 && (
                  <div className="px-6 py-2.5 bg-amber-50/70 border-b border-amber-100 flex items-center gap-2 text-[11px] font-semibold text-amber-800">
                    <Info className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      Terdapat <strong className="tabular-nums">{stats.sentWithoutDate}</strong> data berstatus terkirim lama tanpa tanggal kirim WA tercatat, sehingga tidak dimasukkan ke hitungan bulan tertentu (tetap terhitung di Total Terkirim: <strong className="tabular-nums">{stats.sent}</strong>).
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                  {/* Left: 12-Month Bar Chart & Clickable Month Grid */}
                  <div className="lg:col-span-7 p-6 bg-slate-50/20 space-y-6">
                    <div className="flex items-end justify-between gap-1.5 sm:gap-2 h-44 pt-6 px-1 border-b border-slate-200/80 pb-3">
                      {stats.monthlyCountsInYear.map(m => {
                        const heightPct = m.count > 0 ? Math.max(10, Math.round((m.count / stats.maxMonthlyInYear) * 100)) : 4;
                        const isSelected = m.monthIndex === selectedDashMonth;
                        return (
                          <button
                            key={m.label}
                            type="button"
                            onClick={() => setSelectedDashMonth(m.monthIndex)}
                            title={`${m.label} ${selectedDashYear}: ${m.count} pesan terkirim`}
                            className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer focus:outline-none"
                          >
                            <span
                              className={`text-[10px] font-bold tabular-nums mb-1 transition-colors ${
                                isSelected
                                  ? 'text-teal-700'
                                  : m.count > 0
                                  ? 'text-slate-600 group-hover:text-teal-600'
                                  : 'text-slate-300'
                              }`}
                            >
                              {m.count}
                            </span>
                            <div className="w-full max-w-[30px] flex-1 flex items-end justify-center">
                              <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-full rounded-t-md transition-all duration-300 ${
                                  isSelected
                                    ? 'bg-teal-600 shadow-sm shadow-teal-600/30'
                                    : m.isCurrentMonth
                                    ? 'bg-indigo-500 group-hover:bg-teal-500'
                                    : m.count > 0
                                    ? 'bg-teal-300/90 group-hover:bg-teal-500'
                                    : 'bg-slate-200/80 group-hover:bg-slate-300'
                                }`}
                              />
                            </div>
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider mt-2 ${
                                isSelected
                                  ? 'text-teal-700'
                                  : m.isCurrentMonth
                                  ? 'text-indigo-600'
                                  : 'text-slate-400 group-hover:text-slate-700'
                              }`}
                            >
                              {m.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                      {stats.monthlyCountsInYear.map(m => {
                        const isSelected = m.monthIndex === selectedDashMonth;
                        return (
                          <button
                            key={`card-${m.label}`}
                            type="button"
                            onClick={() => setSelectedDashMonth(m.monthIndex)}
                            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-teal-50 border-teal-400 shadow-xs'
                                : m.isCurrentMonth
                                ? 'bg-indigo-50/40 border-indigo-200 hover:border-teal-300'
                                : 'bg-white border-slate-200/80 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${
                                isSelected ? 'text-teal-700' : m.isCurrentMonth ? 'text-indigo-600' : 'text-slate-500'
                              }`}>
                                {m.shortLabel}
                              </span>
                              {m.isCurrentMonth && (
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" title="Bulan Berjalan" />
                              )}
                            </div>
                            <p className={`text-lg font-bold tabular-nums mt-0.5 ${
                              isSelected ? 'text-teal-800' : m.count > 0 ? 'text-slate-900' : 'text-slate-300'
                            }`}>
                              {m.count}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right: Detail list of messages sent in selected month */}
                  <div className="lg:col-span-5 flex flex-col bg-white">
                    <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                          Daftar Terkirim · {stats.selectedMonthData.label} {selectedDashYear}
                        </h4>
                        <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                          Klik bulan di sebelah kiri untuk melihat detail bulan lain
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-100 tabular-nums whitespace-nowrap">
                        {stats.selectedMonthData.count} Terkirim
                      </span>
                    </div>

                    <div className="p-5 space-y-3 max-h-[340px] overflow-auto custom-scrollbar flex-1">
                      {stats.selectedMonthData.items.length === 0 ? (
                        <div className="text-center py-14 text-slate-300 flex flex-col items-center gap-2.5">
                          <Calendar className="w-9 h-9 opacity-25" />
                          <span className="text-xs font-bold uppercase tracking-wider opacity-60">
                            Belum ada pesan terkirim pada {stats.selectedMonthData.label} {selectedDashYear}
                          </span>
                        </div>
                      ) : (
                        stats.selectedMonthData.items.map((d, idx) => (
                          <div
                            key={`month-${d.nopol}-${d.sent_at || d.timestamp || ''}-${idx}`}
                            className="flex items-center justify-between p-3.5 rounded-xl border border-slate-100 bg-white shadow-xs hover:border-teal-200 transition-all"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-lg bg-teal-50 flex items-center justify-center font-bold text-teal-700 text-xs border border-teal-100 shrink-0">
                                {d.nopol.slice(0, 2)}
                              </div>
                              <div className="min-w-0 truncate">
                                <p className="text-sm font-bold text-slate-900 tracking-tight truncate">{d.nopol}</p>
                                <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider truncate">{d.nama}</p>
                              </div>
                            </div>
                            <div className="text-right shrink-0 ml-2">
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 inline-flex items-center gap-1">
                                <CheckCheck className="w-3 h-3 text-emerald-600" /> {formatSentDateTimeFull(d.sent_at, d.timestamp)}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {currentTab === 'data' && (
            <motion.div 
              key="data"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="space-y-8"
            >
              {/* Form Input */}
              <div className="elegant-card p-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                <div className="flex items-center gap-4 mb-8">
                  <div className="w-12 h-12 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                    <PlusCircle className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-lg tracking-tight">Tambah Wajib Pajak Baru</h3>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Input data kendaraan dan pemilik</p>
                  </div>
                </div>
                <form onSubmit={handleAddData} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider ml-1">No. Polisi</label>
                    <input name="nopol" required placeholder="Contoh: DK 1234 AB" className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 focus:border-blue-600 outline-none transition-all placeholder:text-slate-300" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider ml-1">Nama Pemilik</label>
                    <input name="nama" required placeholder="Masukkan Nama Lengkap" className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 focus:border-blue-600 outline-none transition-all placeholder:text-slate-300" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider ml-1">Jatuh Tempo</label>
                    <input name="tempo" type="date" required className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 focus:border-blue-600 outline-none transition-all" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider ml-1">No. WhatsApp</label>
                    <input name="wa" required placeholder="08123456789" className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 focus:border-blue-600 outline-none transition-all placeholder:text-slate-300" />
                  </div>
                  <div className="flex items-end">
                    <button type="submit" className="btn-primary w-full py-2.5 h-[42px] leading-none">
                      <Plus className="w-4 h-4" /> Simpan Data
                    </button>
                  </div>
                </form>
              </div>

              {/* Table List */}
              <div className="elegant-card overflow-hidden flex flex-col bg-white border border-slate-200 shadow-sm rounded-xl">
                <div className="px-8 py-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-6">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-slate-50 rounded-lg flex items-center justify-center border border-slate-100">
                      <List className="w-5 h-5 text-blue-600" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base tracking-tight">Basis Data Wajib Pajak</h3>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Total terdaftar: {allData.length} Kendaraan</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-3 bg-slate-50 px-4 py-2 rounded-lg border border-slate-100 text-xs text-slate-500">
                      <Search className="w-3.5 h-3.5 text-slate-400" />
                      <input 
                        type="text" 
                        placeholder="Cari Nama / No. Polisi..." 
                        value={filterName}
                        onChange={e => setFilterName(e.target.value)}
                        className="bg-transparent outline-none font-semibold w-40 placeholder:text-slate-300"
                      />
                      {filterName && <button onClick={() => setFilterName('')} className="text-rose-500 font-bold ml-1">X</button>}
                    </div>
                    <div className="flex items-center gap-4 bg-slate-50 px-4 py-2 rounded-lg border border-slate-100 text-xs text-slate-500">
                      <Search className="w-3.5 h-3.5 text-slate-400" />
                      <div className="flex items-center gap-2">
                        <input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} className="bg-transparent outline-none font-semibold uppercase tracking-wider" />
                        <span className="text-slate-300">s/d</span>
                        <input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)} className="bg-transparent outline-none font-semibold uppercase tracking-wider" />
                      </div>
                      {(filterFrom || filterTo) && <button onClick={() => { setFilterFrom(''); setFilterTo(''); }} className="ml-2 text-rose-500 font-bold">X</button>}
                    </div>
                    <button onClick={exportCSV} className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-all shadow-sm flex items-center gap-2">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Laporan CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/50 border-b border-slate-100 text-slate-400 text-[10px] uppercase font-bold tracking-widest">
                        <th className="px-8 py-4 w-16 text-center">No</th>
                        <th className="px-4 py-4 w-40">No. Polisi</th>
                        <th className="px-4 py-4">Nama Pemilik</th>
                        <th className="px-4 py-4">Jatuh Tempo</th>
                        <th className="px-4 py-4 w-32">Status Pesan</th>
                        <th className="px-8 py-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {filteredTableData.length === 0 ? (
                        <tr><td colSpan={6} className="py-20 text-center text-slate-300 font-medium text-xs">Belum ada data tersedia...</td></tr>
                      ) : filteredTableData.map((d, i) => (
                        <tr key={`table-${d.nopol}-${d.jatuh_tempo || ''}-${i}`} className="hover:bg-slate-50/50 transition-all group">
                          <td className="px-8 py-4 text-center text-slate-300 font-mono text-[11px] font-bold">{(i + 1).toString().padStart(2, '0')}</td>
                          <td className="px-4 py-4">
                            <span className="px-3 py-1 bg-slate-900 text-white rounded-md text-xs font-bold tracking-wider inline-block">{d.nopol}</span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-col">
                              <span className="text-sm font-bold text-slate-900 tracking-tight">{d.nama}</span>
                              <span className="text-[10px] font-medium text-slate-400 mt-0.5 flex items-center gap-1.5 uppercase tracking-wider">
                                <MessageCircle className="w-3 h-3 text-emerald-500" /> {d.no_wa}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-col">
                              <span className="text-xs font-bold text-slate-600 tracking-tight">{formatDate(d.jatuh_tempo)}</span>
                              <div className="flex items-center gap-2 mt-1">
                                <div className={`w-1.5 h-1.5 rounded-full ${daysUntil(d.jatuh_tempo) < 0 ? 'bg-rose-500' : 'bg-amber-500'}`} />
                                <span className={`text-[9px] font-bold uppercase tracking-wider ${daysUntil(d.jatuh_tempo) < 0 ? 'text-rose-500' : 'text-amber-500'}`}>
                                  {daysUntil(d.jatuh_tempo) < 0 ? `Telat ${Math.abs(daysUntil(d.jatuh_tempo))} Hari` : `${daysUntil(d.jatuh_tempo)} Hari Lagi`}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-col gap-1">
                              <div className={d.status === 'sent' ? 'status-sent inline-block w-fit' : 'status-pending inline-block w-fit'}>
                                {d.status === 'sent' ? 'Terkirim' : 'Tertunda'}
                              </div>
                              {d.status === 'sent' ? (
                                <span className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                                  <CheckCheck className="w-3 h-3 text-emerald-600 inline shrink-0" />
                                  <span>Sudah di-WA: {formatSentDateTimeFull(d.sent_at, d.timestamp)}</span>
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium text-slate-400">
                                  Belum pernah di-WA
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-8 py-4 text-right">
                            <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-all">
                              <button 
                                onClick={() => sendWA(d)} 
                                title={d.status === 'sent' ? 'Kirim Ulang Pesan WhatsApp' : 'Kirim Pesan WhatsApp'}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                                  d.status === 'sent' 
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100' 
                                    : 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                                }`}
                              >
                                {d.status === 'sent' ? <RotateCcw className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
                              </button>
                              <button onClick={() => setEditTarget(d)} title="Edit Data" className="w-8 h-8 bg-white shadow-sm border border-slate-200 flex items-center justify-center text-slate-400 hover:text-blue-600 hover:border-blue-200 rounded-lg transition-all">
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => setDeleteTarget(d)} title="Hapus Data" className="w-8 h-8 bg-white shadow-sm border border-slate-200 flex items-center justify-center text-slate-300 hover:text-rose-500 hover:border-rose-200 rounded-lg transition-all">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-8 py-4 bg-slate-50/50 border-t border-slate-50 text-center">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Sistem Pengelolaan Data Samsat • Kabupaten Bangli</p>
                </div>
              </div>
            </motion.div>
          )}

          {currentTab === 'blast' && (
            <motion.div 
              key="blast"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="space-y-8"
            >
              <div className="elegant-card p-8 bg-white border border-slate-200 shadow-sm rounded-xl">
                {/* Header Blast */}
                <div className="flex flex-wrap items-center justify-between gap-6 mb-8">
                  <div className="flex items-center gap-5">
                    <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/20">
                      <Send className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-xl tracking-tight leading-none">Automasi Pengiriman Pesan (Kirim Data)</h3>
                      <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-2 flex items-center gap-2">
                        <span className="w-2 h-2 bg-emerald-500 rounded-full inline-block" /> Protokol Komunikasi Massal & Riwayat Kirim WA per No. Polisi
                      </p>
                    </div>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-3">
                    {/* View Mode Toggle */}
                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
                      <button
                        onClick={() => setBlastViewMode('grid')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          blastViewMode === 'grid' 
                            ? 'bg-white text-slate-900 shadow-xs' 
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>Kartu</span>
                      </button>
                      <button
                        onClick={() => setBlastViewMode('table')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                          blastViewMode === 'table' 
                            ? 'bg-white text-slate-900 shadow-xs' 
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        <List className="w-3.5 h-3.5" />
                        <span>Tabel</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setCurrentTab('perangkat')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        sendingMethod === 'device'
                          ? waDeviceStatus.status === 'connected'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-amber-50 border-amber-200 text-amber-700'
                          : sendingMethod === 'cloud_api'
                          ? 'bg-indigo-50 border-indigo-100 text-indigo-700'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                      title="Kelola Perangkat WhatsApp"
                    >
                      {sendingMethod === 'device' ? (
                        <>
                          <QrCode className="w-3.5 h-3.5" />
                          <span>
                            {waDeviceStatus.status === 'connected'
                              ? `Perangkat WA (+${waDeviceStatus.device?.phone || 'Tertaut'})`
                              : 'Perangkat Belum Scan QR'}
                          </span>
                        </>
                      ) : sendingMethod === 'cloud_api' ? (
                        '📡 Cloud API'
                      ) : (
                        '💻 WhatsApp Web'
                      )}
                    </button>
                    <button 
                      onClick={sendBlastAll}
                      disabled={filteredBlastData.filter(d => d.status === 'pending').length === 0}
                      className="bg-blue-600 disabled:bg-slate-100 disabled:text-slate-300 text-white font-bold px-6 py-2.5 rounded-xl shadow-lg shadow-blue-600/20 transition-all flex items-center gap-2.5 active:scale-95 text-xs"
                    >
                      <MessageCircle className="w-4 h-4" /> 
                      <span>Kirim Sekaligus ({filteredBlastData.filter(d => d.status === 'pending').length} Pending)</span>
                    </button>
                  </div>
                </div>

                {/* Status Summary Quick Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Target Ditampilkan</p>
                      <p className="text-xl font-bold text-slate-800 tracking-tight mt-0.5">{filteredBlastData.length} Kendaraan</p>
                    </div>
                    <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                      <Database className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Sudah Pernah di-WA</p>
                      <p className="text-xl font-bold text-emerald-900 tracking-tight mt-0.5">
                        {filteredBlastData.filter(d => d.status === 'sent').length} Kendaraan
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-lg bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-700">
                      <CheckCheck className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Belum Pernah di-WA</p>
                      <p className="text-xl font-bold text-amber-900 tracking-tight mt-0.5">
                        {filteredBlastData.filter(d => d.status !== 'sent').length} Kendaraan
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-lg bg-amber-100 border border-amber-300 flex items-center justify-center text-amber-700">
                      <Clock className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* Filters */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 p-6 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">Cari Nama / No. Polisi</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input 
                        type="text" 
                        value={blastFilterSearch} 
                        onChange={e => setBlastFilterSearch(e.target.value)}
                        placeholder="Contoh: Sudiana / DK 4512..."
                        className="w-full bg-white border border-slate-200 rounded-lg pl-10 pr-4 py-2.5 text-sm font-semibold text-slate-600 outline-none focus:border-blue-600 shadow-sm transition-all"
                      />
                      {blastFilterSearch && (
                        <button onClick={() => setBlastFilterSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-rose-500 font-bold hover:scale-110 transition-transform">X</button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">Rentang Waktu</label>
                    <select value={blastFilterDays} onChange={e => setBlastFilterDays(e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 outline-none focus:border-blue-600 shadow-sm transition-all">
                      <option value="all">Semua Data</option>
                      <option value="7">7 Hari Ke Depan</option>
                      <option value="14">14 Hari Ke Depan</option>
                      <option value="30">30 Hari Ke Depan</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">Filter Bulan</label>
                    <select value={blastFilterMonth} onChange={e => setBlastFilterMonth(e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 outline-none focus:border-blue-600 shadow-sm transition-all">
                      <option value="all">Semua Bulan</option>
                      <option value="0">Januari</option>
                      <option value="1">Februari</option>
                      <option value="2">Maret</option>
                      <option value="3">April</option>
                      <option value="4">Mei</option>
                      <option value="5">Juni</option>
                      <option value="6">Juli</option>
                      <option value="7">Agustus</option>
                      <option value="8">September</option>
                      <option value="9">Oktober</option>
                      <option value="10">November</option>
                      <option value="11">Desember</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider ml-1">Filter Status Pengiriman</label>
                    <select value={blastFilterStatus} onChange={e => setBlastFilterStatus(e.target.value)} className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 outline-none focus:border-blue-600 shadow-sm transition-all">
                      <option value="all">Semua Status ({allData.length})</option>
                      <option value="pending">Belum Pernah di-WA ({stats.pending})</option>
                      <option value="sent">Sudah Pernah di-WA ({stats.sent})</option>
                    </select>
                  </div>
                </div>

                {/* View: Grid or Table */}
                {blastViewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 max-h-[600px] overflow-auto pr-2 custom-scrollbar">
                    {filteredBlastData.length === 0 ? (
                      <div className="col-span-full py-28 text-center text-slate-300 flex flex-col items-center gap-3">
                        <div className="p-6 bg-slate-50 rounded-full border border-slate-100">
                          <Search className="w-8 h-8 opacity-20" />
                        </div>
                        <span className="text-xs font-bold uppercase tracking-widest opacity-60">Tidak ada data yang sesuai filter</span>
                      </div>
                    ) : (
                      filteredBlastData.map((d, idx) => {
                        const isSent = d.status === 'sent';
                        return (
                          <div 
                            key={`blast-grid-${d.nopol}-${d.jatuh_tempo || ''}-${idx}`} 
                            className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                              isSent 
                                ? 'bg-gradient-to-b from-emerald-50/50 via-white to-white border-emerald-200/90 shadow-sm hover:border-emerald-400' 
                                : 'bg-white border-slate-200/90 shadow-sm hover:border-blue-200'
                            }`}
                          >
                            <div>
                              {/* Top Bar Card */}
                              <div className="flex items-start justify-between gap-3 mb-3">
                                <span className="px-3 py-1 bg-slate-900 text-white rounded-lg text-xs font-extrabold tracking-wider inline-block shadow-sm">
                                  {d.nopol}
                                </span>
                                {isSent ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-bold shadow-xs">
                                    <CheckCheck className="w-3.5 h-3.5 text-emerald-600" /> Sudah Pernah di-WA
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-bold">
                                    <Clock className="w-3.5 h-3.5 text-slate-400" /> Belum di-WA
                                  </span>
                                )}
                              </div>

                              {/* Owner & WA */}
                              <h4 className="font-bold text-slate-900 text-base tracking-tight mb-1 truncate" title={d.nama}>
                                {d.nama}
                              </h4>
                              <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold">
                                <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                                <span>{d.no_wa}</span>
                              </div>

                              {/* Due date */}
                              <div className="mt-3 flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                                <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Jatuh Tempo:</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-slate-700">{formatDate(d.jatuh_tempo)}</span>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                    daysUntil(d.jatuh_tempo) < 0 
                                      ? 'bg-rose-50 text-rose-600 border border-rose-100' 
                                      : 'bg-amber-50 text-amber-600 border border-amber-100'
                                  }`}>
                                    {daysUntil(d.jatuh_tempo) < 0 ? `+${Math.abs(daysUntil(d.jatuh_tempo))} Hari` : `${daysUntil(d.jatuh_tempo)} Hari Lagi`}
                                  </span>
                                </div>
                              </div>

                              {/* KETERANGAN TANGGAL KIRIM WA */}
                              {isSent ? (
                                <div className="mt-3.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                                  <div className="flex items-center gap-1.5 text-emerald-900 font-bold text-xs">
                                    <CheckCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span>Keterangan Riwayat WA:</span>
                                  </div>
                                  <p className="text-xs text-emerald-800 font-medium mt-1 pl-5 leading-snug">
                                    No. Polisi ini <strong className="text-emerald-950 font-bold underline decoration-emerald-400">sudah pernah di-WA</strong> pada tanggal:
                                  </p>
                                  <div className="mt-1 pl-5 flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                                    <Calendar className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span>{formatSentDateTimeFull(d.sent_at, d.timestamp)}</span>
                                  </div>
                                </div>
                              ) : (
                                <div className="mt-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                                  <div className="flex items-center gap-1.5 text-slate-700 font-bold text-xs">
                                    <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                                    <span>Keterangan Riwayat WA:</span>
                                  </div>
                                  <p className="text-xs text-slate-500 font-medium mt-1 pl-5 leading-snug">
                                    No. Polisi ini <strong className="text-slate-700 font-bold">belum pernah dikirimkan</strong> pesan WhatsApp
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Action Button */}
                            <div className="mt-4 pt-3 border-t border-slate-100">
                              {isSent ? (
                                <button 
                                  onClick={() => sendWA(d)}
                                  className="w-full py-2.5 px-4 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xs"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>Kirim Ulang WA</span>
                                </button>
                              ) : (
                                <button 
                                  onClick={() => sendWA(d)}
                                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md shadow-blue-600/20"
                                >
                                  <Send className="w-3.5 h-3.5 text-white" />
                                  <span>Kirim WA Sekarang</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : (
                  /* View Mode: Table */
                  <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] uppercase font-bold tracking-widest">
                          <th className="px-5 py-4 w-14 text-center">No</th>
                          <th className="px-4 py-4 w-36">No. Polisi</th>
                          <th className="px-4 py-4">Nama Pemilik</th>
                          <th className="px-4 py-4 w-36">No. WhatsApp</th>
                          <th className="px-4 py-4 w-44">Jatuh Tempo</th>
                          <th className="px-5 py-4">Keterangan Riwayat WA</th>
                          <th className="px-5 py-4 text-right w-36">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredBlastData.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-20 text-center text-slate-300 font-medium">
                              Tidak ada data yang sesuai filter
                            </td>
                          </tr>
                        ) : (
                          filteredBlastData.map((d, idx) => {
                            const isSent = d.status === 'sent';
                            return (
                              <tr key={`blast-table-${d.nopol}-${d.jatuh_tempo || ''}-${idx}`} className={`hover:bg-slate-50/80 transition-all ${isSent ? 'bg-emerald-50/20' : ''}`}>
                                <td className="px-5 py-4 text-center font-mono text-slate-400 text-xs font-bold">
                                  {(idx + 1).toString().padStart(2, '0')}
                                </td>
                                <td className="px-4 py-4">
                                  <span className="px-3 py-1 bg-slate-900 text-white rounded-md text-xs font-extrabold tracking-wider inline-block">
                                    {d.nopol}
                                  </span>
                                </td>
                                <td className="px-4 py-4">
                                  <span className="font-bold text-slate-900 text-sm block">{d.nama}</span>
                                </td>
                                <td className="px-4 py-4 font-mono font-medium text-slate-600">
                                  {d.no_wa}
                                </td>
                                <td className="px-4 py-4">
                                  <span className="font-semibold text-slate-700 block">{formatDate(d.jatuh_tempo)}</span>
                                  <span className={`text-[10px] font-bold ${daysUntil(d.jatuh_tempo) < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                                    {daysUntil(d.jatuh_tempo) < 0 ? `Telat ${Math.abs(daysUntil(d.jatuh_tempo))} Hari` : `${daysUntil(d.jatuh_tempo)} Hari Lagi`}
                                  </span>
                                </td>
                                <td className="px-5 py-4">
                                  {isSent ? (
                                    <div className="flex flex-col gap-1">
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold w-fit">
                                        <CheckCheck className="w-3.5 h-3.5 text-emerald-600" /> Sudah Pernah di-WA
                                      </span>
                                      <span className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5 mt-0.5">
                                        <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                                        {formatSentDateTimeFull(d.sent_at, d.timestamp)}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="flex flex-col gap-0.5">
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-medium w-fit">
                                        <Clock className="w-3.5 h-3.5 text-slate-400" /> Belum Pernah di-WA
                                      </span>
                                      <span className="text-[10px] text-slate-400 italic">Status: Pending</span>
                                    </div>
                                  )}
                                </td>
                                <td className="px-5 py-4 text-right">
                                  {isSent ? (
                                    <button 
                                      onClick={() => sendWA(d)}
                                      className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold rounded-lg text-xs inline-flex items-center gap-1.5 transition-all active:scale-95 shadow-xs"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                                      <span>Kirim Ulang</span>
                                    </button>
                                  ) : (
                                    <button 
                                      onClick={() => sendWA(d)}
                                      className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs inline-flex items-center gap-1.5 transition-all active:scale-95 shadow-sm shadow-blue-600/20"
                                    >
                                      <Send className="w-3.5 h-3.5 text-white" />
                                      <span>Kirim WA</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {currentTab === 'statistik' && (
            <motion.div 
              key="statistik"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-12"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                <div className="elegant-card p-12 flex flex-col items-center bg-white relative overflow-hidden">
                  <div className="absolute left-0 top-0 w-32 h-32 bg-purple-50/50 rounded-full blur-3xl" />
                  <div className="w-full flex items-center justify-between mb-12 relative z-10">
                    <div>
                      <h3 className="font-black text-[#0e1318] text-xl tracking-tight">System Efficiency</h3>
                      <p className="text-[11px] text-slate-400 font-black uppercase tracking-widest mt-1">Data Processing Metrics</p>
                    </div>
                    <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center border border-slate-100 shadow-sm">
                      <PieChart className="w-6 h-6 text-canva-purple" />
                    </div>
                  </div>
                  
                  <div className="relative w-64 h-64 flex items-center justify-center">
                    <svg className="w-full h-full transform -rotate-90" viewBox="0 0 224 224">
                      <circle cx="112" cy="112" r="90" fill="transparent" stroke="#f2f3f7" strokeWidth="24" />
                      <circle 
                        cx="112" cy="112" r="90" fill="transparent" 
                        stroke="url(#canvaGradient)" strokeWidth="24" strokeLinecap="round"
                        strokeDasharray="565.48" 
                        strokeDashoffset={565.48 - (565.48 * (stats.sent / (stats.total || 1)))} 
                        className="transition-all duration-1000 ease-out"
                      />
                      <defs>
                        <linearGradient id="canvaGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#7d2ae8" />
                          <stop offset="100%" stopColor="#00c4cc" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute flex flex-col items-center">
                      <span className="text-5xl font-black text-[#0e1318] tracking-tighter">{Math.round((stats.sent / (stats.total || 1)) * 100)}%</span>
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mt-2 translate-y-1">Synced Node</span>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-8 w-full mt-14 bg-[#f2f3f7]/50 p-8 rounded-[32px] border border-white shadow-inner relative z-10">
                    <div className="text-center">
                       <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">Delivered</p>
                       <p className="text-2xl font-black text-canva-purple">{stats.sent}</p>
                    </div>
                    <div className="text-center border-l border-white/50">
                       <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">In Buffer</p>
                       <p className="text-2xl font-black text-canva-cyan">{stats.pending}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-10">
                  <div className="p-12 canva-gradient rounded-[40px] shadow-2xl shadow-purple-500/20 relative overflow-hidden group">
                    <div className="absolute right-0 top-0 w-48 h-48 bg-white/10 rounded-full blur-3xl -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-700" />
                    <div className="flex items-center gap-5 mb-10 relative z-10">
                       <div className="w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center border border-white/30 shadow-inner">
                         <BarChart2 className="w-7 h-7 text-white" />
                       </div>
                       <div>
                         <h4 className="text-white font-black text-2xl tracking-tight">Kesehatan Data</h4>
                         <p className="text-white/60 text-[10px] font-black uppercase tracking-[0.2em]">Real-time Health Score</p>
                       </div>
                    </div>
                    <div className="space-y-10 relative z-10">
                      <div>
                        <div className="flex justify-between text-[11px] font-black text-white/50 uppercase tracking-[0.2em] mb-4">
                          <span>Valid Node Access</span>
                          <span className="text-white">{Math.round((stats.total - stats.overdue.length) / (stats.total || 1) * 100)}%</span>
                        </div>
                        <div className="h-4 bg-white/10 rounded-[20px] overflow-hidden border border-white/10 p-1">
                          <div className="h-full bg-emerald-400 rounded-full shadow-[0_0_15px_rgba(52,211,153,0.5)] transition-all duration-1000" style={{ width: `${((stats.total - stats.overdue.length) / (stats.total || 1)) * 100}%` }} />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] font-black text-white/50 uppercase tracking-[0.2em] mb-4">
                          <span>Overdue Protocol</span>
                          <span className="text-rose-300">{Math.round(stats.overdue.length / (stats.total || 1) * 100)}%</span>
                        </div>
                        <div className="h-4 bg-white/10 rounded-[20px] overflow-hidden border border-white/10 p-1">
                          <div className="h-full bg-rose-500 rounded-full shadow-[0_0_15px_rgba(244,63,94,0.5)] transition-all duration-1000" style={{ width: `${(stats.overdue.length / (stats.total || 1)) * 100}%` }} />
                        </div>
                      </div>
                    </div>
                    <div className="mt-12 text-[11px] text-white/40 font-black uppercase tracking-[0.1em] border-t border-white/10 pt-6">Last Intelligence Sync: {new Date().toLocaleTimeString()} WITA</div>
                  </div>

                  <div className="elegant-card p-10 bg-white overflow-hidden relative group border-none">
                    <div className="absolute -right-4 -bottom-4 opacity-5 group-hover:opacity-10 transition-opacity duration-500">
                       <TrendingUp className="w-24 h-24 text-canva-purple" />
                    </div>
                    <div className="flex items-center gap-3 mb-6">
                      <div className="w-8 h-8 rounded-full bg-purple-50 flex items-center justify-center">
                        <TrendingUp className="w-4 h-4 text-canva-purple" />
                      </div>
                      <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Prediksi Intelijen</h4>
                    </div>
                    <p className="text-[15px] font-bold text-slate-700 leading-[1.7] italic border-l-4 border-canva-purple pl-6">
                      Terdapat <span className="text-canva-purple not-italic font-black decoration-purple-100 decoration-[6px] underline-offset-[-2px] tracking-tight">{stats.dueSoon.length} unit kendaraan</span> terdeteksi akan mencapai masa jatuh tempo. <span className="text-slate-900 not-italic font-black">Rekomendasi:</span> Segera inisiasi messaging protocol.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {currentTab === 'template' && (
            <motion.div 
              key="template"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="max-w-4xl mx-auto"
            >
              <div className="elegant-card p-10 bg-white border border-slate-200 shadow-sm rounded-xl overflow-hidden relative">
                <div className="absolute top-0 left-0 w-full h-1.5 bg-blue-600" />
                <div className="flex items-center gap-6 mb-10">
                  <div className="w-14 h-14 bg-slate-900 rounded-lg flex items-center justify-center shadow-lg shadow-slate-900/10">
                    <FileText className="w-7 h-7 text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-2xl tracking-tight leading-none">Konfigurasi Template Pesan</h3>
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-2">Format pengiriman pesan otomatis</p>
                  </div>
                </div>

                <div className="space-y-8">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="p-6 bg-slate-50 rounded-xl border border-slate-100 shadow-inner">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-blue-500" /> Variabel Data Otomatis
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { tag: '[Nama]', desc: 'Nama Pemilik' },
                          { tag: '[Nopol]', desc: 'No. Polisi' },
                          { tag: '[Tanggal]', desc: 'Tgl Jatuh Tempo' },
                          { tag: '[Waktu]', desc: 'Pagi/Siang/Sore/Malam' },
                          { tag: '[IdAcak]', desc: 'Kode Acak 5 Karakter' }
                        ].map(v => (
                          <div key={v.tag} className="bg-white border border-slate-200 p-2 rounded-lg text-xs shadow-sm flex flex-col gap-1">
                            <span className="font-bold text-blue-600 font-mono">{v.tag}</span>
                            <span className="text-[10px] text-slate-400 font-medium">{v.desc}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="p-6 bg-slate-50 rounded-xl border border-slate-100 shadow-inner">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" /> Sintaks Variasi Pesan (Spintax) 🛡️
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed mb-3 font-medium">
                        Ketik beberapa alternatif kata di dalam kurung kurawal <code className="font-mono font-bold text-indigo-600 bg-white px-1.5 py-0.5 rounded border border-slate-200">{"{...|...}"}</code> yang dipisahkan dengan tanda pipa <code className="font-mono font-bold text-indigo-600 bg-white px-1 py-0.5 rounded border border-slate-200">|</code>. Sistem akan memilih salah satu secara acak pada setiap pengiriman pesan agar terhindar dari pemblokiran (banned).
                      </p>
                      <div className="bg-white border border-slate-200 p-2.5 rounded-lg text-[11px] text-slate-600 font-medium font-mono leading-relaxed shadow-sm">
                        <span className="text-indigo-600 font-bold">Contoh:</span> <br />
                        {"{Halo|Selamat [Waktu]|Yth.} [Nama], kami {informasikan|beritahukan}... "}
                      </div>
                    </div>
                  </div>

                  {/* Anti-Ban Safeguard Toggle */}
                  <div className="p-5 bg-blue-50/50 rounded-xl border border-blue-100/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-blue-900 tracking-tight flex items-center gap-2">
                        <span>🛡️ Sistem Tambahan Anti-Banned</span>
                        <span className="bg-blue-600 text-[9px] font-bold text-white px-1.5 py-0.5 rounded-full uppercase tracking-wider">Direkomendasikan</span>
                      </h4>
                      <p className="text-xs text-slate-500 font-medium leading-relaxed">
                        Secara otomatis menyematkan kode referensi unik di akhir setiap pesan (contoh: <code className="font-mono text-[11px] bg-blue-100 text-blue-800 px-1 py-0.5 rounded font-bold">[Ref: #A4F92]</code>) untuk memastikan keunikan pesan 100%.
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input 
                        type="checkbox" 
                        checked={useAntiBan} 
                        onChange={e => setUseAntiBan(e.target.checked)} 
                        className="sr-only peer" 
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>

                  {/* Metode Pengiriman WhatsApp Select Card */}
                  <div className="p-6 bg-slate-50 rounded-2xl border border-slate-200/60 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h4 className="text-sm font-bold text-slate-800 tracking-tight flex items-center gap-2">
                          <MessageCircle className="w-4 h-4 text-emerald-500" />
                          <span>Metode Pengiriman WhatsApp</span>
                        </h4>
                        <p className="text-xs text-slate-400 mt-0.5 font-medium">Pilih Perangkat Tertaut (Scan Barcode), WhatsApp Web (Manual), atau Cloud API Meta</p>
                      </div>
                      <div className="flex flex-wrap bg-slate-200/70 p-1 rounded-xl gap-1">
                        <button
                          type="button"
                          onClick={() => setSendingMethod('device')}
                          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${sendingMethod === 'device' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                        >
                          Perangkat (Scan QR)
                        </button>
                        <button
                          type="button"
                          onClick={() => setSendingMethod('wa_web')}
                          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${sendingMethod === 'wa_web' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                        >
                          WhatsApp Web
                        </button>
                        <button
                          type="button"
                          onClick={() => setSendingMethod('cloud_api')}
                          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${sendingMethod === 'cloud_api' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                        >
                          Cloud API (Meta)
                        </button>
                      </div>
                    </div>

                    {sendingMethod === 'device' && (
                      <div className="bg-white p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                        <div className="flex items-start gap-3.5">
                          <div className={`p-2 rounded-lg ${waDeviceStatus.status === 'connected' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'} flex-shrink-0`}>
                            <Smartphone className="w-5 h-5" />
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                              <span>Status Perangkat Tertaut:</span>
                              <span className={waDeviceStatus.status === 'connected' ? 'text-emerald-700' : 'text-amber-700'}>
                                {waDeviceStatus.status === 'connected'
                                  ? `Terhubung (+${waDeviceStatus.device?.phone || '-'})`
                                  : 'Belum Terhubung'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 leading-relaxed">
                              {waDeviceStatus.status === 'connected'
                                ? 'Perangkat WhatsApp aktif di dalam aplikasi dan siap mengirim blast secara otomatis.'
                                : 'Buka menu Perangkat untuk memindai Barcode QR WhatsApp terlebih dahulu.'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentTab('perangkat')}
                          className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                        >
                          {waDeviceStatus.status === 'connected' ? 'Kelola Perangkat' : 'Scan Barcode Sekarang'}
                        </button>
                      </div>
                    )}

                    {sendingMethod === 'cloud_api' && (
                      <div className="bg-white p-4 rounded-xl border border-slate-100 flex items-start gap-3.5">
                        <div className={`p-2 rounded-lg ${waConfig?.configured ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'} flex-shrink-0`}>
                          <Shield className="w-5 h-5" />
                        </div>
                        <div className="space-y-1 w-full">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-700">Status Integrasi Meta Cloud API:</span>
                            {waConfig?.configured ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> Terhubung
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Menunggu Kunci Rahasia (.env)
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 font-medium leading-relaxed">
                            {waConfig?.configured 
                              ? "Server backend terhubung dengan token Meta dan Phone ID Anda. Siap mengirim pesan instan secara otomatis."
                              : "WhatsApp Cloud API membutuhkan token akses dan Phone ID dari Meta Developer. Harap tambahkan kunci WHATSAPP_ACCESS_TOKEN dan WHATSAPP_PHONE_NUMBER_ID di tab Pengaturan / Secrets Anda."}
                          </p>
                          <div className="flex items-center gap-4 mt-2">
                            <button
                              type="button"
                              onClick={checkWaConfigStatus}
                              className="text-[10px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 hover:bg-blue-100/70 px-2 py-1 rounded transition-all"
                            >
                              <RefreshCw className="w-3 h-3" /> Cek Ulang Konfigurasi
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider ml-1">Isi Format Pesan</label>
                    <textarea 
                      value={template}
                      onChange={e => setTemplate(e.target.value)}
                      className="w-full min-h-[220px] p-6 bg-white border border-slate-200 rounded-xl text-slate-700 font-medium focus:border-blue-600 outline-none transition-all leading-relaxed text-sm shadow-sm"
                      placeholder="Contoh: {Halo|Selamat [Waktu]} [Nama], kami {ingatkan|informasikan} bahwa pajak kendaraan No. Pol [Nopol]..."
                    />
                  </div>

                  <div className="bg-slate-900 p-8 rounded-xl relative overflow-hidden shadow-2xl">
                    <div className="absolute top-0 right-0 px-6 py-2 bg-blue-600 text-[10px] font-bold text-white uppercase tracking-[0.3em] rounded-bl-xl flex items-center gap-1">
                      <span>Pratinjau Pesan</span>
                    </div>
                    
                    <div className="flex flex-col sm:flex-row gap-4 mt-6 items-start justify-between">
                      <div className="flex gap-4 w-full">
                        <div className="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-500/20">
                          <MessageCircle className="w-5 h-5 text-white" />
                        </div>
                        <div className="bg-white text-slate-700 p-6 rounded-xl rounded-tl-none max-w-[95%] text-sm leading-relaxed font-medium shadow-sm border border-slate-100 whitespace-pre-wrap w-full">
                          {previewMessage}
                          <div className="mt-3 flex justify-end">
                            <span className="text-[10px] text-slate-300 font-bold uppercase tracking-widest">Terkirim • Baru Saja</span>
                          </div>
                        </div>
                      </div>

                      <button 
                        type="button"
                        onClick={() => setPreviewTrigger(prev => prev + 1)}
                        className="flex-shrink-0 flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-lg text-xs font-bold transition-all active:scale-95 shadow-md"
                        title="Acak Spintax Ulang"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Acak Spintax</span>
                      </button>
                    </div>
                  </div>
                  
                  <button onClick={() => showToast('Template berhasil disimpan')} className="bg-blue-600 hover:bg-blue-700 w-full py-4 text-white font-bold rounded-lg shadow-lg shadow-blue-600/20 active:scale-[0.98] transition-all text-sm uppercase tracking-widest">
                    Simpan Perubahan Template
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {currentTab === 'perangkat' && (
            <motion.div
              key="perangkat"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <DeviceView
                deviceStatus={waDeviceStatus}
                onRefreshStatus={checkWaDeviceStatus}
                onConnect={connectWaDevice}
                onDisconnect={disconnectWaDevice}
                onNotify={showToast}
                sendingMethod={sendingMethod}
                onSelectDeviceMethod={() => {
                  setSendingMethod('device');
                  showToast('Jalur pengiriman diaktifkan ke Perangkat WhatsApp Tertaut');
                }}
                onOpenBlast={() => setCurrentTab('blast')}
                isAdmin={userRole === 'admin'}
              />
            </motion.div>
          )}

          {currentTab === 'laporan' && (
            <motion.div
              key="laporan"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="print-report-wrapper max-w-7xl mx-auto pb-12 print:max-w-none print:pb-0"
            >
              <ReportView
                allData={allData}
                onRefresh={loadFromGoogleSheet}
                initialMode={reportMode}
                initialMonth={selectedDashMonth}
                initialYear={selectedDashYear}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* --- Modals --- */}
      <AnimatePresence>
        {deleteTarget && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
             <motion.div 
               initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
               onClick={() => setDeleteTarget(null)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
             />
             <motion.div 
               initial={{ scale: 0.95, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 10 }}
               className="bg-white rounded-2xl p-8 shadow-2xl max-w-sm w-full relative z-[210] border border-slate-200 overflow-hidden"
             >
                <div className="w-16 h-16 bg-rose-50 rounded-xl flex items-center justify-center mb-6 mx-auto group">
                   <Trash2 className="w-8 h-8 text-rose-500 transition-transform group-hover:scale-110" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2 text-center tracking-tight">Hapus Data Wajib Pajak?</h3>
                <p className="text-xs text-slate-500 mb-8 leading-relaxed text-center font-medium">Data dengan plat nomor <span className="text-rose-600 font-bold">{deleteTarget.nopol}</span> akan dihapus secara permanen dari sistem.</p>
                <div className="grid grid-cols-2 gap-4">
                   <button onClick={() => setDeleteTarget(null)} className="py-2.5 rounded-lg font-bold text-xs uppercase tracking-widest text-slate-500 bg-slate-100 hover:bg-slate-200 transition-all">Batal</button>
                   <button onClick={handleConfirmDelete} className="py-2.5 rounded-lg font-bold text-xs uppercase tracking-widest text-white bg-rose-600 hover:bg-rose-700 transition-all shadow-lg shadow-rose-600/20">Hapus Data</button>
                </div>
             </motion.div>
          </div>
        )}

        {editTarget && (
           <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <motion.div 
               initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
               onClick={() => setEditTarget(null)} className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
             />
             <motion.div 
               initial={{ scale: 0.95, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 10 }}
               className="bg-white rounded-2xl p-10 shadow-2xl max-w-2xl w-full relative z-[210] border border-slate-200"
             >
                <div className="flex items-center justify-between mb-8">
                   <div className="flex items-center gap-4">
                     <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center">
                        <Edit2 className="w-6 h-6 text-blue-600" />
                     </div>
                     <div>
                       <h3 className="text-xl font-bold text-slate-900 tracking-tight">Ubah Data Wajib Pajak</h3>
                       <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Lakukan modifikasi pada parameter data</p>
                     </div>
                   </div>
                   <button onClick={() => setEditTarget(null)} className="w-10 h-10 flex items-center justify-center hover:bg-slate-100 rounded-lg transition-all group"><X className="w-5 h-5 text-slate-300 group-hover:text-rose-500 transition-colors" /></button>
                </div>
                <form onSubmit={handleSaveEdit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2 col-span-2 md:col-span-1">
                    <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider ml-1">No. Polisi</label>
                    <input name="nopol" defaultValue={editTarget.nopol} required className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-blue-600 transition-all font-semibold text-slate-700 shadow-sm" />
                  </div>
                  <div className="space-y-2 col-span-2 md:col-span-1">
                    <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider ml-1">Nama Pemilik</label>
                    <input name="nama" defaultValue={editTarget.nama} required className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-blue-600 transition-all font-semibold text-slate-700 shadow-sm" />
                  </div>
                  <div className="space-y-2 col-span-2 md:col-span-1">
                    <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider ml-1">Jatuh Tempo</label>
                    <input name="tempo" type="date" defaultValue={editTarget.jatuh_tempo} required className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-blue-600 transition-all font-semibold text-slate-700 shadow-sm" />
                  </div>
                  <div className="space-y-2 col-span-2 md:col-span-1">
                    <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider ml-1">No. WhatsApp</label>
                    <input name="wa" defaultValue={editTarget.no_wa} required className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-blue-600 transition-all font-semibold text-slate-700 shadow-sm" />
                  </div>
                  <div className="pt-6 border-t border-slate-100 col-span-2 flex gap-4">
                    <button type="button" onClick={() => setEditTarget(null)} className="flex-1 py-2.5 bg-white border border-slate-200 text-slate-500 rounded-lg font-bold text-xs uppercase tracking-widest hover:bg-slate-50 transition-all shadow-sm">Batalkan</button>
                    <button type="submit" className="flex-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs uppercase tracking-widest shadow-lg shadow-blue-600/20 active:scale-[0.98] transition-all">Simpan Perubahan</button>
                  </div>
                </form>
             </motion.div>
          </div>
        )}

        {/* Blast Progress Overlay for WhatsApp Cloud API */}
        {blastProgress && (
          <div className="fixed inset-0 z-[300] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => !blastProgress.active && setBlastProgress(null)}
              className="absolute inset-0 bg-slate-900/70 backdrop-blur-md" 
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 15 }} 
              animate={{ scale: 1, opacity: 1, y: 0 }} 
              exit={{ scale: 0.95, opacity: 0, y: 15 }}
              className="bg-white rounded-3xl p-8 shadow-2xl max-w-lg w-full relative z-[310] border border-slate-200 overflow-hidden"
            >
              <div className="flex items-center gap-4 mb-6">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${blastProgress.active ? 'bg-indigo-50 text-indigo-600' : 'bg-emerald-50 text-emerald-600'}`}>
                  {blastProgress.active ? (
                    <RefreshCw className="w-6 h-6 animate-spin" />
                  ) : (
                    <CheckCircle className="w-6 h-6 text-emerald-500" />
                  )}
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-900 tracking-tight">
                    {blastProgress.active ? 'Mengirim Pesan Massal...' : 'Proses Blast Selesai!'}
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5 font-bold uppercase tracking-wider">
                    Metode: {sendingMethod === 'device' ? 'Perangkat WhatsApp Tertaut (Scan QR)' : 'WhatsApp Cloud API (Meta)'}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex justify-between text-xs font-bold text-slate-500">
                  <span>Progress Pengiriman:</span>
                  <span className="font-mono text-slate-800">{blastProgress.sent} / {blastProgress.total} Sukses</span>
                </div>
                
                <div className="h-3 bg-slate-100 rounded-full overflow-hidden p-0.5 border border-slate-200/50">
                  <div 
                    className="h-full bg-indigo-600 rounded-full shadow-[0_0_10px_rgba(79,70,229,0.3)] transition-all duration-300"
                    style={{ width: `${(blastProgress.sent / blastProgress.total) * 100}%` }}
                  />
                </div>

                {blastProgress.active && blastProgress.currentName && (
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex items-center justify-between">
                    <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Mengirim ke:</span>
                    <span className="text-xs font-bold text-slate-700 font-mono">{blastProgress.currentName}</span>
                  </div>
                )}

                {blastProgress.errors.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-rose-500 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Gagal ({blastProgress.errors.length})
                    </span>
                    <div className="max-h-[120px] overflow-y-auto bg-rose-50/50 border border-rose-100 p-3 rounded-xl text-[11px] font-medium text-rose-700 space-y-1.5 font-mono custom-scrollbar">
                      {blastProgress.errors.map((err, idx) => (
                        <div key={idx} className="flex items-start gap-1.5 leading-relaxed">
                          <span>•</span>
                          <span>{err}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {!blastProgress.active && (
                <div className="mt-8">
                  <button 
                    onClick={() => setBlastProgress(null)}
                    className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs uppercase tracking-widest transition-all shadow-lg active:scale-[0.98]"
                  >
                    Tutup Progress
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="h-16 bg-white border-t border-slate-200 px-10 flex items-center justify-between flex-shrink-0 text-[10px] font-bold text-slate-400 tracking-wider uppercase print:hidden">
        <div>© 2024 SAMSAT BANGLI · KABUPATEN BANGLI, BALI</div>
        <div className="flex items-center gap-8">
          <span className="flex items-center gap-2"><div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> Server Terhubung</span>
          <span className="flex items-center gap-2"><Shield className="w-3.5 h-3.5 text-slate-200" /> Keamanan Terjamin</span>
        </div>
      </footer>
    </div>
  </div>
  );
}
