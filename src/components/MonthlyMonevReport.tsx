import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Printer,
  Download,
  SlidersHorizontal,
  Plus,
  Trash2,
  RotateCcw,
  FileText,
  Calendar
} from 'lucide-react';
import { TaxPayer } from '../types.ts';
import {
  isSentInMonth,
  isDueInMonth,
  getAvailableReportYears
} from '../utils/sentStats.ts';

interface MonthlyMonevReportProps {
  allData: TaxPayer[];
  useSampleData: boolean;
  initialMonth?: number;
  initialYear?: number;
}

interface StrategyItem {
  id: string;
  issue: string;
  strategy: string;
  timeline: string;
  pic: string;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember'
];

// Reference sample distribution matching the 7,275 dataset when sample mode is active
const SAMPLE_MONEV_YEARLY = [
  { year: '≤ 2020', total: 89, sent: 14 },
  { year: '2021', total: 61, sent: 9 },
  { year: '2022', total: 67, sent: 11 },
  { year: '2023', total: 176, sent: 28 },
  { year: '2024', total: 771, sent: 96 },
  { year: '2025', total: 2200, sent: 285 },
  { year: '2026', total: 1860, sent: 242 },
  { year: '≥ 2027', total: 2053, sent: 173 }
];

const DEFAULT_ISSUES = [
  'Masih ditemukan nomor WhatsApp Wajib Pajak pada basis data kendaraan yang tidak aktif, sudah berganti nomor, atau belum terdaftar pada layanan WhatsApp.',
  'Adanya pembatasan ritme pengiriman (rate-limit) pada WhatsApp sehingga pengiriman massal dalam jumlah besar dalam satu waktu berisiko memicu pembatasan akun sementara.',
  'Data kendaraan dengan masa jatuh tempo tahun-tahun lama (tunggakan multi-tahun) memiliki tingkat validitas kontak lebih rendah karena kendaraan sudah berpindah tangan atau belum balik nama.',
  'Keterlambatan sinkronisasi pembaruan status pelunasan pajak dari loket pelayanan ke basis data pengingat menyebabkan beberapa Wajib Pajak yang baru membayar masih masuk antrian.'
];

const DEFAULT_STRATEGIES: StrategyItem[] = [
  {
    id: 'str-1',
    issue: 'Validitas nomor WhatsApp Wajib Pajak tidak aktif / berubah',
    strategy:
      'Melakukan verifikasi dan pembaruan nomor HP/WhatsApp Wajib Pajak secara langsung saat pelayanan di loket induk Samsat Bangli, Samsat Keliling, dan gerai pelayanan.',
    timeline: 'Berkelanjutan (Harian)',
    pic: 'Petugas Loket & Pendataan'
  },
  {
    id: 'str-2',
    issue: 'Risiko pembatasan akun saat pengiriman massal',
    strategy:
      'Menerapkan penjadwalan pengiriman bertahap (batching 50–100 pesan/sesi), mengaktifkan variasi kata (Spintax) dan kode referensi Anti-Ban, serta menggunakan perangkat tertaut khusus operasional.',
    timeline: 'Setiap Sesi Blast',
    pic: 'Admin WA Blast'
  },
  {
    id: 'str-3',
    issue: 'Tunggakan kendaraan tahun lama & pindah tangan',
    strategy:
      'Melakukan klasterisasi prioritas pengiriman (H-7 jatuh tempo & H+1 s/d H+30 terlebih dahulu) serta menindaklanjuti tunggakan lama melalui penagihan terpadu bersama tim lapangan.',
    timeline: 'Minggu II & IV',
    pic: 'Tim Penagihan & Kasi'
  },
  {
    id: 'str-4',
    issue: 'Sinkronisasi status pembayaran sebelum pengiriman',
    strategy:
      'Mewajibkan pemutakhiran dan sinkronisasi data Google Sheet / basis data sebelum eksekusi WA Blast harian agar Wajib Pajak yang sudah melunasi pajak tidak menerima pengingat ulang.',
    timeline: 'Setiap Pagi (08.00 WITA)',
    pic: 'Operator Data'
  }
];

export const MonthlyMonevReport: React.FC<MonthlyMonevReportProps> = ({
  allData,
  useSampleData,
  initialMonth,
  initialYear
}) => {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    String(typeof initialMonth === 'number' ? initialMonth : now.getMonth())
  );
  const [selectedYear, setSelectedYear] = useState<string>(() =>
    String(typeof initialYear === 'number' ? initialYear : now.getFullYear())
  );
  const [filterScope, setFilterScope] = useState<'all' | 'period'>('period');

  useEffect(() => {
    if (typeof initialMonth === 'number') {
      setSelectedMonth(String(initialMonth));
    }
  }, [initialMonth]);

  useEffect(() => {
    if (typeof initialYear === 'number') {
      setSelectedYear(String(initialYear));
    }
  }, [initialYear]);

  // Editable official metadata
  const [showEditor, setShowEditor] = useState(false);
  const [signatoryTitle, setSignatoryTitle] = useState(
    'Kepala UPTD. Pelayanan Pajak dan Retribusi Daerah Provinsi Bali di Kabupaten Bangli'
  );
  const [signatoryName, setSignatoryName] = useState('................................................');
  const [signatoryNip, setSignatoryNip] = useState('NIP. ........................................');
  const [issues, setIssues] = useState<string[]>(DEFAULT_ISSUES);
  const [strategies, setStrategies] = useState<StrategyItem[]>(DEFAULT_STRATEGIES);
  const [newIssueText, setNewIssueText] = useState('');
  const [kopImgError, setKopImgError] = useState(false);
  const [kopSrc, setKopSrc] = useState<string>('/assets/aistudio/image_8d1e3cd1.png');

  useEffect(() => {
    document.body.classList.add('has-print-portal');
    return () => {
      document.body.classList.remove('has-print-portal');
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/assets/aistudio/image_8d1e3cd1.png')
      .then(res => (res.ok ? res.blob() : Promise.reject(new Error('Image fetch failed'))))
      .then(blob => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (!cancelled && typeof reader.result === 'string') {
            setKopSrc(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      })
      .catch(() => {
        // Keep static path fallback
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const formatNum = (num: number) => new Intl.NumberFormat('id-ID').format(num);
  const formatPct = (pct: number) =>
    new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1
    }).format(pct) + '%';

  const periodLabel = `${MONTH_NAMES[parseInt(selectedMonth, 10)]} ${selectedYear}`;

  const daysUntil = (d: string) => {
    if (!d) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return 0;
    dt.setHours(0, 0, 0, 0);
    return Math.ceil((dt.getTime() - today.getTime()) / 86400000);
  };

  const getYearFromTempo = (tempoStr: string): string => {
    if (!tempoStr) return 'Lainnya';
    const match = tempoStr.trim().match(/\b(19\d\d|20\d\d)\b/);
    if (match) return match[1];
    const dt = new Date(tempoStr);
    if (!isNaN(dt.getTime())) return String(dt.getFullYear());
    return 'Lainnya';
  };

  const availableYears = useMemo(() => {
    return getAvailableReportYears(allData).map(String);
  }, [allData]);

  // Compute Monev statistics from live data or sample data
  const monevStats = useMemo(() => {
    if (useSampleData) {
      const total = 7275;
      const sent = 858;
      const pending = 6417;
      const successRate = (sent / total) * 100;
      const pendingRate = (pending / total) * 100;
      const dueSoonCount = 412;
      const overdueCount = 1164;
      const upcomingCount = total - overdueCount - dueSoonCount;

      const breakdown = SAMPLE_MONEV_YEARLY.map(row => ({
        label: row.year,
        total: row.total,
        sent: row.sent,
        pending: row.total - row.sent,
        rate: row.total > 0 ? (row.sent / row.total) * 100 : 0
      }));

      return {
        total,
        sent,
        pending,
        sentInPeriodCount: sent,
        successRate,
        pendingRate,
        dueSoonCount,
        overdueCount,
        upcomingCount,
        breakdown
      };
    }

    const monthNum = parseInt(selectedMonth, 10);
    const yearNum = parseInt(selectedYear, 10);

    const sentInPeriodItems = allData.filter(item => isSentInMonth(item, yearNum, monthNum));
    const sentInPeriodCount = sentInPeriodItems.length;

    let dataset: TaxPayer[];
    if (filterScope === 'period') {
      const pendingInPeriodItems = allData.filter(
        item => item.status !== 'sent' && isDueInMonth(item, yearNum, monthNum)
      );
      dataset = [...sentInPeriodItems, ...pendingInPeriodItems];
    } else {
      dataset = [...allData];
    }

    const total = dataset.length;
    const sent =
      filterScope === 'period'
        ? sentInPeriodCount
        : dataset.filter(d => d.status === 'sent').length;
    const pending = total - sent;
    const successRate = total > 0 ? (sent / total) * 100 : 0;
    const pendingRate = total > 0 ? (pending / total) * 100 : 0;

    const dueSoonCount = dataset.filter(d => {
      const diff = daysUntil(d.jatuh_tempo);
      return diff >= 0 && diff <= 7;
    }).length;
    const overdueCount = dataset.filter(d => daysUntil(d.jatuh_tempo) < 0).length;
    const upcomingCount = Math.max(0, total - dueSoonCount - overdueCount);

    // Group by Year for chart & table
    const yearMap: Record<string, { total: number; sent: number }> = {};
    dataset.forEach(item => {
      const yr = getYearFromTempo(item.jatuh_tempo);
      if (!yearMap[yr]) yearMap[yr] = { total: 0, sent: 0 };
      yearMap[yr].total += 1;
      if (item.status === 'sent') yearMap[yr].sent += 1;
    });

    const sortedYears = Object.keys(yearMap).sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.localeCompare(b);
    });

    const breakdown = sortedYears.map(yr => {
      const t = yearMap[yr].total;
      const s = yearMap[yr].sent;
      return {
        label: yr,
        total: t,
        sent: s,
        pending: t - s,
        rate: t > 0 ? (s / t) * 100 : 0
      };
    });

    return {
      total,
      sent,
      pending,
      sentInPeriodCount,
      successRate,
      pendingRate,
      dueSoonCount,
      overdueCount,
      upcomingCount,
      breakdown
    };
  }, [allData, useSampleData, filterScope, selectedMonth, selectedYear]);

  // Pie Chart Geometry
  const pieGeometry = useMemo(() => {
    const total = monevStats.total;
    const cx = 95;
    const cy = 95;
    const r = 76;
    if (total === 0) return { mode: 'empty' as const, cx, cy, r };
    const ratio = monevStats.sent / total;
    if (ratio <= 0) return { mode: 'allPending' as const, cx, cy, r };
    if (ratio >= 1) return { mode: 'allSent' as const, cx, cy, r };

    const start = -Math.PI / 2;
    const end = start + 2 * Math.PI * ratio;
    const x0 = cx + r * Math.cos(start);
    const y0 = cy + r * Math.sin(start);
    const x1 = cx + r * Math.cos(end);
    const y1 = cy + r * Math.sin(end);
    const largeArc = ratio > 0.5 ? 1 : 0;

    return {
      mode: 'split' as const,
      cx,
      cy,
      r,
      pathSent: `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${largeArc} 1 ${x1} ${y1} Z`,
      pathPending: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${1 - largeArc} 1 ${x0} ${y0} Z`
    };
  }, [monevStats]);

  // Bar Chart scaling
  const maxBarValue = useMemo(() => {
    if (monevStats.breakdown.length === 0) return 10;
    const max = Math.max(...monevStats.breakdown.map(b => b.total));
    return max > 0 ? max : 10;
  }, [monevStats.breakdown]);

  const handlePrint = () => {
    requestAnimationFrame(() => {
      window.print();
    });
  };

  const handleExportMonevCSV = () => {
    const lines: string[] = [];
    lines.push('LAPORAN MONITORING DAN EVALUASI WA BLAST SAMSAT KABUPATEN BANGLI');
    lines.push(`Periode;${periodLabel}`);
    lines.push(`Sumber Data;${useSampleData ? 'Simulasi Data (7.275)' : 'Basis Data Sistem'}`);
    lines.push('');
    lines.push('I. RINGKASAN REALISASI');
    lines.push(`Total Target Data;${monevStats.total}`);
    lines.push(`Berhasil Terkirim (Sent);${monevStats.sent};${formatPct(monevStats.successRate)}`);
    lines.push(`Belum Terkirim (Pending);${monevStats.pending};${formatPct(monevStats.pendingRate)}`);
    lines.push(`Mendekati Jatuh Tempo (<= 7 Hari);${monevStats.dueSoonCount}`);
    lines.push(`Tunggakan / Lewat Jatuh Tempo;${monevStats.overdueCount}`);
    lines.push('');
    lines.push('II. DISTRIBUSI & REALISASI PER KELOMPOK TAHUN');
    lines.push('Tahun;Target Data;Terkirim (Sent);Pending;Realisasi (%)');
    monevStats.breakdown.forEach(row => {
      lines.push(`${row.label};${row.total};${row.sent};${row.pending};${formatPct(row.rate)}`);
    });
    lines.push('');
    lines.push('III. PERMASALAHAN');
    issues.forEach((iss, i) => lines.push(`${i + 1};"${iss.replace(/"/g, '""')}"`));
    lines.push('');
    lines.push('IV. RENCANA STRATEGI');
    lines.push('No;Permasalahan;Rencana Strategi;Target Waktu;PIC');
    strategies.forEach((s, i) => {
      lines.push(
        `${i + 1};"${s.issue.replace(/"/g, '""')}";"${s.strategy.replace(/"/g, '""')}";"${s.timeline}";"${s.pic}"`
      );
    });

    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Laporan_Monev_WA_Blast_Bangli_${selectedMonth}_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAddIssue = () => {
    const trimmed = newIssueText.trim();
    if (!trimmed) return;
    setIssues(prev => [...prev, trimmed]);
    setNewIssueText('');
  };

  const handleUpdateStrategy = (id: string, field: keyof StrategyItem, value: string) => {
    setStrategies(prev => prev.map(item => (item.id === id ? { ...item, [field]: value } : item)));
  };

  const handleAddStrategy = () => {
    setStrategies(prev => [
      ...prev,
      {
        id: `str-${Date.now()}`,
        issue: 'Kendala operasional baru',
        strategy: 'Langkah strategis penanganan',
        timeline: 'Bulan Berjalan',
        pic: 'Tim Operasional'
      }
    ]);
  };

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  // Evaluation narrative dynamically reflects actual numbers
  const realizationSummaryText = useMemo(() => {
    if (monevStats.total === 0) {
      return `Pada periode ${periodLabel}, belum terdapat data target atau pesan terkirim yang tercatat pada cakupan periode ini. Silakan pilih cakupan "Seluruh Basis Data" atau lakukan pengiriman WA Blast terlebih dahulu untuk menghasilkan analisis realisasi.`;
    }
    const rate = monevStats.successRate;
    const performanceClause =
      rate >= 75
        ? 'menunjukkan kinerja penyampaian informasi yang sangat baik dan efektif'
        : rate >= 40
        ? 'menunjukkan progres penyampaian informasi yang cukup baik, namun masih memerlukan percepatan pada sisa antrian'
        : 'masih berada pada tahap awal distribusi sehingga perlu optimalisasi pengiriman terjadwal pada minggu berjalan';

    const scopeNote =
      !useSampleData && filterScope === 'all'
        ? ` (dengan capaian pengiriman khusus pada bulan ${periodLabel} sebanyak ${formatNum(monevStats.sentInPeriodCount)} unit)`
        : '';

    return `Berdasarkan hasil rekapitulasi sistem WA Blast UPTD. Pelayanan Pajak dan Retribusi Daerah Provinsi Bali di Kabupaten Bangli pada periode ${periodLabel}, dari total target sebanyak ${formatNum(monevStats.total)} unit kendaraan Wajib Pajak, telah berhasil dikirimkan notifikasi pengingat sebanyak ${formatNum(monevStats.sent)} unit (${formatPct(monevStats.successRate)})${scopeNote} dan masih terdapat ${formatNum(monevStats.pending)} unit (${formatPct(monevStats.pendingRate)}) dalam status antrian (pending). Capaian tersebut ${performanceClause}. Selain itu, teridentifikasi sebanyak ${formatNum(monevStats.dueSoonCount)} unit kendaraan berada pada kategori mendekati jatuh tempo (≤ 7 hari) dan ${formatNum(monevStats.overdueCount)} unit kendaraan tercatat telah melewati tanggal jatuh tempo (tunggakan) yang menjadi prioritas utama penjangkauan komunikasi persuasif.`;
  }, [monevStats, periodLabel, filterScope, useSampleData]);

  const isWideChart = monevStats.breakdown.length > 9;

  const reportDocumentContent = (
    <>
      {/* KOP SURAT RESMI */}
      <div className="mb-6 print:mb-4">
        {!kopImgError ? (
          <div className="w-full">
            <img
              src={kopSrc}
              alt="Kop Surat Pemerintah Provinsi Bali - Badan Pendapatan Daerah UPTD. PPRD Kabupaten Bangli"
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="sync"
              onError={() => setKopImgError(true)}
              className="w-full h-auto object-contain max-h-[155px] mx-auto block"
            />
          </div>
        ) : (
            <div className="text-center py-4 space-y-1">
              <p className="text-sm font-bold tracking-wide uppercase">Pemerintah Provinsi Bali</p>
              <p className="text-base font-extrabold tracking-wide uppercase">
                Badan Pendapatan Daerah
              </p>
              <p className="text-sm font-bold uppercase">
                UPTD. Pelayanan Pajak dan Retribusi Daerah Provinsi Bali di Kabupaten Bangli
              </p>
              <p className="text-xs text-slate-700">
                JL. Lettu Lila Nomor 11, Bangli (80613), Telepon : (0366) 5502329
              </p>
              <p className="text-xs text-slate-700">
                Laman : www.bapenda.baliprov.go.id/category/samsatbangli, Pos-el :
                uptdbangli2021@gmail.com
              </p>
            </div>
          )}
          {/* Classic Official Government Double Line Rule */}
          <div className="mt-2 border-b-[3px] border-slate-900" />
          <div className="mt-[2px] border-b border-slate-900" />
        </div>

        {/* JUDUL & IDENTITAS LAPORAN */}
        <section className="text-center mb-7">
          <h1 className="text-base sm:text-lg font-extrabold tracking-wide uppercase text-slate-950 leading-snug">
            Laporan Monitoring dan Evaluasi Bulanan
          </h1>
          <h2 className="text-sm sm:text-base font-bold uppercase text-slate-800 mt-0.5 leading-snug">
            Pelaksanaan Layanan Pengingat Pajak Kendaraan Bermotor (WA Blast)
          </h2>
          <p className="text-xs sm:text-sm font-semibold text-slate-700 mt-1">
            Kabupaten Bangli · Periode Bulan {periodLabel}
          </p>
        </section>

        {/* I. PENDAHULUAN */}
        <section className="mb-7 space-y-2.5">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5">
            I. Pendahuluan
          </h3>
          <p className="text-xs sm:text-[13px] leading-relaxed text-slate-800 text-justify">
            Dalam rangka optimalisasi penerimaan Pendapatan Asli Daerah (PAD) khususnya sektor Pajak
            Kendaraan Bermotor (PKB) serta meningkatkan kualitas pelayanan informasi kepada
            masyarakat, UPTD. Pelayanan Pajak dan Retribusi Daerah Provinsi Bali di Kabupaten Bangli
            melaksanakan program penyampaian pesan pengingat jatuh tempo pajak kendaraan secara
            terstruktur melalui kanal WhatsApp (WA Blast). Laporan Monitoring dan Evaluasi ini disusun
            untuk memberikan gambaran menyeluruh mengenai capaian realisasi pengiriman, distribusi
            jatuh tempo objek pajak, kendala teknis maupun administratif di lapangan, serta rencana
            strategis tindak lanjut pada periode bulan berikutnya.
          </p>
        </section>

        {/* II. URAIAN DAN PENJELASAN HASIL DAN REALISASI */}
        <section className="mb-7 space-y-4">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5">
            II. Uraian dan Penjelasan Hasil dan Realisasi
          </h3>

          {/* 4 Metric Boxes */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 print-avoid-break">
            <div className="bg-slate-50 border border-slate-300 rounded-lg p-3.5 text-center">
              <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                Total Target Data
              </p>
              <p className="text-2xl font-extrabold text-[#1e4b8a] font-mono tabular-nums mt-1">
                {formatNum(monevStats.total)}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">Objek Kendaraan</p>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-300 rounded-lg p-3.5 text-center">
              <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                {filterScope === 'period' && !useSampleData
                  ? `Terkirim (${periodLabel})`
                  : 'Realisasi Terkirim'}
              </p>
              <p className="text-2xl font-extrabold text-emerald-700 font-mono tabular-nums mt-1">
                {formatNum(monevStats.sent)}
              </p>
              <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                {filterScope === 'all' && !useSampleData
                  ? `${formatPct(monevStats.successRate)} · Bln ini: ${formatNum(monevStats.sentInPeriodCount)}`
                  : `${formatPct(monevStats.successRate)} dari target`}
              </p>
            </div>

            <div className="bg-amber-50/70 border border-amber-300 rounded-lg p-3.5 text-center">
              <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                Belum Terkirim (Pending)
              </p>
              <p className="text-2xl font-extrabold text-amber-700 font-mono tabular-nums mt-1">
                {formatNum(monevStats.pending)}
              </p>
              <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                {formatPct(monevStats.pendingRate)} sisa antrian
              </p>
            </div>

            <div className="bg-rose-50/70 border border-rose-300 rounded-lg p-3.5 text-center">
              <p className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">
                Prioritas Penagihan
              </p>
              <p className="text-2xl font-extrabold text-rose-700 font-mono tabular-nums mt-1">
                {formatNum(monevStats.overdueCount + monevStats.dueSoonCount)}
              </p>
              <p className="text-[10px] text-rose-700 font-semibold mt-0.5">
                {formatNum(monevStats.dueSoonCount)} H-7 · {formatNum(monevStats.overdueCount)} Tunggakan
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-[13px] leading-relaxed text-slate-800 text-justify">
            {realizationSummaryText}
          </p>
        </section>

        {/* III. TABEL REKAPITULASI DATA & REALISASI */}
        <section className="mb-7 space-y-5">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5">
            III. Tabel Rekapitulasi Hasil dan Realisasi Pengiriman
          </h3>

          {/* Table 1: Status Pengiriman & Klasifikasi Jatuh Tempo */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700 print:break-after-avoid">
              Tabel 1. Rekapitulasi Status Pengiriman dan Klasifikasi Jatuh Tempo Wajib Pajak
            </p>
            <div className="border border-slate-300 overflow-hidden print:overflow-visible">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#1e4b8a] text-white">
                    <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a] w-10">
                      No
                    </th>
                    <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a]">
                      Indikator / Kategori Status
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a] w-28">
                      Jumlah (Unit)
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a] w-24">
                      Persentase
                    </th>
                    <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a]">
                      Keterangan Evaluasi
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white border-b border-slate-200">
                    <td className="py-2 px-3 text-center font-mono border-x border-slate-200">1</td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-x border-slate-200">
                      Berhasil Terkirim (Sent)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 border-x border-slate-200">
                      {formatNum(monevStats.sent)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 border-x border-slate-200">
                      {formatPct(monevStats.successRate)}
                    </td>
                    <td className="py-2 px-3 text-slate-600 border-x border-slate-200">
                      Pesan pengingat pajak berhasil tersampaikan ke nomor WhatsApp Wajib Pajak
                    </td>
                  </tr>
                  <tr className="bg-slate-50/50 border-b border-slate-200">
                    <td className="py-2 px-3 text-center font-mono border-x border-slate-200">2</td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-x border-slate-200">
                      Belum Terkirim (Pending)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 border-x border-slate-200">
                      {formatNum(monevStats.pending)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-amber-700 border-x border-slate-200">
                      {formatPct(monevStats.pendingRate)}
                    </td>
                    <td className="py-2 px-3 text-slate-600 border-x border-slate-200">
                      Menunggu jadwal pengiriman bertahap (batching) periode berjalan
                    </td>
                  </tr>
                  <tr className="bg-white border-b border-slate-200">
                    <td className="py-2 px-3 text-center font-mono border-x border-slate-200">3</td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-x border-slate-200">
                      Mendekati Jatuh Tempo (≤ 7 Hari)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      {formatNum(monevStats.dueSoonCount)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      {formatPct(
                        monevStats.total > 0 ? (monevStats.dueSoonCount / monevStats.total) * 100 : 0
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600 border-x border-slate-200">
                      Prioritas utama pengingat preventif sebelum tanggal jatuh tempo
                    </td>
                  </tr>
                  <tr className="bg-slate-50/50 border-b border-slate-300">
                    <td className="py-2 px-3 text-center font-mono border-x border-slate-200">4</td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-x border-slate-200">
                      Lewat Jatuh Tempo (Tunggakan)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 font-semibold border-x border-slate-200">
                      {formatNum(monevStats.overdueCount)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 font-semibold border-x border-slate-200">
                      {formatPct(
                        monevStats.total > 0 ? (monevStats.overdueCount / monevStats.total) * 100 : 0
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-600 border-x border-slate-200">
                      Memerlukan himbauan persuasif & tindak lanjut penagihan aktif
                    </td>
                  </tr>
                  <tr className="bg-slate-100 border-t-2 border-b-2 border-slate-900 font-bold">
                    <td className="py-2 px-3 text-center border-x border-slate-200" colSpan={2}>
                      Total Target Objek Pajak (Sent + Pending)
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      {formatNum(monevStats.total)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      100,0%
                    </td>
                    <td className="py-2 px-3 text-slate-700 border-x border-slate-200">
                      Keseluruhan data terdaftar dalam sistem monitoring
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 2: Distribusi & Realisasi per Tahun Jatuh Tempo */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700 print:break-after-avoid">
              Tabel 2. Realisasi Pengiriman WA Blast Berdasarkan Tahun Jatuh Tempo Kendaraan
            </p>
            <div className="border border-slate-300 overflow-hidden print:overflow-visible">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#1e4b8a] text-white">
                    <th className="py-2 px-3 text-center font-bold border border-[#1e4b8a] w-28">
                      Tahun Tempo
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a]">
                      Total Target
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a]">
                      Terkirim (Sent)
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a]">
                      Pending
                    </th>
                    <th className="py-2 px-3 text-right font-bold border border-[#1e4b8a] w-28">
                      Realisasi (%)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {monevStats.breakdown.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 italic">
                        Tidak ada rincian data untuk periode ini
                      </td>
                    </tr>
                  ) : (
                    monevStats.breakdown.map((row, idx) => (
                      <tr
                        key={row.label}
                        className={`border-b border-slate-200 ${
                          idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'
                        }`}
                      >
                        <td className="py-1.5 px-3 text-center font-semibold text-slate-800 border-x border-slate-200">
                          {row.label}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-800 border-x border-slate-200">
                          {formatNum(row.total)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold border-x border-slate-200">
                          {formatNum(row.sent)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-amber-700 border-x border-slate-200">
                          {formatNum(row.pending)}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold border-x border-slate-200">
                          {formatPct(row.rate)}
                        </td>
                      </tr>
                    ))
                  )}
                  <tr className="bg-slate-100 border-t-2 border-b-2 border-slate-900 font-bold">
                    <td className="py-2 px-3 text-center border-x border-slate-200">Total</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      {formatNum(monevStats.total)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-800 border-x border-slate-200">
                      {formatNum(monevStats.sent)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-800 border-x border-slate-200">
                      {formatNum(monevStats.pending)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums border-x border-slate-200">
                      {formatPct(monevStats.successRate)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* IV. GRAFIK CAPAIAN & DISTRIBUSI */}
        <section className="mb-7 space-y-4 print-avoid-break">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5 print:break-after-avoid">
            IV. Grafik Visualisasi Capaian &amp; Distribusi
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-12 print:grid-cols-12 gap-5 print:gap-3 items-stretch">
            {/* Grafik 1: Pie Chart Proporsi Status */}
            <div
              className={`${
                isWideChart
                  ? 'md:col-span-12 print:col-span-12'
                  : 'md:col-span-5 print:col-span-5'
              } border border-slate-300 p-4 print:p-3 bg-white flex flex-col justify-between`}
            >
              <h4 className="text-xs font-bold text-slate-900 text-center uppercase tracking-wide mb-3">
                Grafik 1. Proporsi Status Pengiriman
              </h4>
              <div
                className={`flex ${
                  isWideChart ? 'flex-col sm:flex-row print:flex-row' : 'flex-col'
                } items-center justify-center gap-4 my-auto`}
              >
                <div className="w-[180px] h-[180px] shrink-0">
                  <svg viewBox="0 0 190 190" className="w-full h-full">
                    {pieGeometry.mode === 'empty' ? (
                      <circle cx={95} cy={95} r={76} fill="#e2e8f0" />
                    ) : pieGeometry.mode === 'allPending' ? (
                      <circle cx={95} cy={95} r={76} fill="#c0504d" />
                    ) : pieGeometry.mode === 'allSent' ? (
                      <circle cx={95} cy={95} r={76} fill="#2563eb" />
                    ) : (
                      <>
                        <path
                          d={pieGeometry.pathSent}
                          fill="#2563eb"
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        />
                        <path
                          d={pieGeometry.pathPending}
                          fill="#c0504d"
                          stroke="#ffffff"
                          strokeWidth="1.5"
                        />
                      </>
                    )}
                    <circle cx={95} cy={95} r={42} fill="#ffffff" />
                    <text
                      x={95}
                      y={92}
                      textAnchor="middle"
                      className="fill-slate-900 font-bold text-[15px]"
                      style={{ fontFamily: 'JetBrains Mono, monospace' }}
                    >
                      {formatPct(monevStats.successRate)}
                    </text>
                    <text
                      x={95}
                      y={108}
                      textAnchor="middle"
                      className="fill-slate-500 font-semibold text-[9px] uppercase"
                    >
                      Realisasi
                    </text>
                  </svg>
                </div>

                <div
                  className={`${
                    isWideChart ? 'w-full sm:w-72 print:w-72' : 'w-full border-t border-slate-100 pt-3'
                  } space-y-2 text-[11px]`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-2 text-slate-700 font-medium">
                      <span className="w-3 h-3 bg-[#2563eb] inline-block shrink-0" />
                      Berhasil Terkirim (Sent)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatNum(monevStats.sent)} ({formatPct(monevStats.successRate)})
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-2 text-slate-700 font-medium">
                      <span className="w-3 h-3 bg-[#c0504d] inline-block shrink-0" />
                      Belum Terkirim (Pending)
                    </span>
                    <span className="font-mono tabular-nums font-bold text-slate-900">
                      {formatNum(monevStats.pending)} ({formatPct(monevStats.pendingRate)})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Grafik 2: Bar Chart Target vs Terkirim per Kelompok Tahun */}
            <div
              className={`${
                isWideChart
                  ? 'md:col-span-12 print:col-span-12'
                  : 'md:col-span-7 print:col-span-7'
              } border border-slate-300 p-4 print:p-3 bg-white flex flex-col justify-between`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Grafik 2. Target vs Realisasi Terkirim per Tahun
                </h4>
                <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-600">
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-slate-300 inline-block" /> Target
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-[#1e4b8a] inline-block" /> Terkirim
                  </span>
                </div>
              </div>

              {monevStats.breakdown.length === 0 ? (
                <div className="h-[220px] flex items-center justify-center text-xs text-slate-400 italic">
                  Belum ada data untuk ditampilkan pada grafik
                </div>
              ) : (
                <div className="w-full overflow-x-auto print:overflow-visible">
                  <svg
                    viewBox={`0 0 ${Math.max(420, monevStats.breakdown.length * 56 + 40)} 220`}
                    className="w-full h-auto max-h-[220px]"
                  >
                    {/* Horizontal Grid Lines */}
                    {[0, 0.25, 0.5, 0.75, 1].map((step, i) => {
                      const y = 175 - step * 145;
                      const val = Math.round(maxBarValue * step);
                      return (
                        <g key={i}>
                          <line
                            x1={38}
                            y1={y}
                            x2={Math.max(420, monevStats.breakdown.length * 56 + 30)}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray={step === 0 ? undefined : '3 3'}
                            strokeWidth={step === 0 ? 1.2 : 1}
                          />
                          <text
                            x={33}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-400 text-[8.5px]"
                            style={{ fontFamily: 'JetBrains Mono, monospace' }}
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {/* Bars */}
                    {monevStats.breakdown.map((item, idx) => {
                      const groupX = 50 + idx * 54;
                      const hTotal = Math.max(2, (item.total / maxBarValue) * 145);
                      const hSent = item.sent > 0 ? Math.max(2, (item.sent / maxBarValue) * 145) : 0;
                      const yTotal = 175 - hTotal;
                      const ySent = 175 - hSent;

                      return (
                        <g key={item.label}>
                          {/* Target Bar */}
                          <rect
                            x={groupX}
                            y={yTotal}
                            width={18}
                            height={hTotal}
                            fill="#cbd5e1"
                            rx={2}
                          />
                          <text
                            x={groupX + 9}
                            y={yTotal - 4}
                            textAnchor="middle"
                            className="fill-slate-600 text-[8px] font-semibold"
                            style={{ fontFamily: 'JetBrains Mono, monospace' }}
                          >
                            {item.total}
                          </text>

                          {/* Sent Bar */}
                          <rect
                            x={groupX + 20}
                            y={ySent}
                            width={18}
                            height={hSent}
                            fill="#1e4b8a"
                            rx={2}
                          />
                          {item.sent > 0 && (
                            <text
                              x={groupX + 29}
                              y={ySent - 4}
                              textAnchor="middle"
                              className="fill-[#1e4b8a] text-[8px] font-bold"
                              style={{ fontFamily: 'JetBrains Mono, monospace' }}
                            >
                              {item.sent}
                            </text>
                          )}

                          {/* Year Label */}
                          <text
                            x={groupX + 19}
                            y={192}
                            textAnchor="middle"
                            className="fill-slate-700 text-[9px] font-bold"
                          >
                            {item.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* V. IDENTIFIKASI PERMASALAHAN */}
        <section className="mb-7 space-y-2.5">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5 print:break-after-avoid">
            V. Identifikasi Permasalahan dan Kendala di Lapangan
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed print:break-after-avoid">
            Selama periode pelaksanaan pengingat pajak kendaraan bermotor melalui WA Blast di
            Kabupaten Bangli, ditemukan beberapa kendala operasional sebagai berikut:
          </p>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs sm:text-[13px] text-slate-800 leading-relaxed">
            {issues.map((iss, idx) => (
              <li key={idx} className="pl-1 text-justify print-avoid-break">
                {iss}
              </li>
            ))}
          </ol>
        </section>

        {/* VI. RENCANA STRATEGI & TINDAK LANJUT */}
        <section className="mb-8 space-y-3">
          <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5 print:break-after-avoid">
            VI. Rencana Strategi dan Langkah Tindak Lanjut
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed print:break-after-avoid">
            Sebagai upaya perbaikan dan peningkatan persentase keberhasilan pengiriman pada bulan
            berikutnya, ditetapkan rencana strategi operasional sebagai berikut:
          </p>

          <div className="border border-slate-300 overflow-hidden print:overflow-visible">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#1e4b8a] text-white">
                  <th className="py-2 px-3 text-center font-bold border border-[#1e4b8a] w-10">
                    No
                  </th>
                  <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a] w-48">
                    Permasalahan Utama
                  </th>
                  <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a]">
                    Rencana Strategi &amp; Langkah Aksi
                  </th>
                  <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a] w-32">
                    Target Waktu
                  </th>
                  <th className="py-2 px-3 text-left font-bold border border-[#1e4b8a] w-32">
                    Penanggung Jawab
                  </th>
                </tr>
              </thead>
              <tbody>
                {strategies.map((st, idx) => (
                  <tr
                    key={st.id}
                    className={`border-b border-slate-200 ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'
                    }`}
                  >
                    <td className="py-2 px-3 text-center font-mono border-x border-slate-200 align-top">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-x border-slate-200 align-top">
                      {st.issue}
                    </td>
                    <td className="py-2 px-3 text-slate-700 border-x border-slate-200 align-top leading-relaxed">
                      {st.strategy}
                    </td>
                    <td className="py-2 px-3 text-slate-700 border-x border-slate-200 align-top font-medium">
                      {st.timeline}
                    </td>
                    <td className="py-2 px-3 text-slate-700 border-x border-slate-200 align-top">
                      {st.pic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* VII. PENUTUP & TANDA TANGAN */}
        <section className="space-y-6 print-avoid-break">
          <div className="space-y-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#1e3a8a] border-b border-slate-200 pb-1.5">
              VII. Penutup
            </h3>
            <p className="text-xs sm:text-[13px] leading-relaxed text-slate-800 text-justify">
              Demikian Laporan Monitoring dan Evaluasi pelaksanaan layanan WA Blast pengingat pajak
              kendaraan bermotor di Kabupaten Bangli periode {periodLabel} ini disusun sebagai bahan
              evaluasi kinerja dan dasar pengambilan langkah strategis guna mendukung optimalisasi
              pelayanan serta peningkatan kepatuhan Wajib Pajak di lingkungan UPTD. Pelayanan Pajak
              dan Retribusi Daerah Provinsi Bali di Kabupaten Bangli.
            </p>
          </div>

          <div className="flex justify-end pt-4">
            <div className="w-full sm:w-80 text-center text-xs sm:text-[13px] space-y-1">
              <p className="text-slate-800">Bangli, {todayFormatted}</p>
              <p className="font-bold text-slate-900 leading-snug">{signatoryTitle}</p>
              <div className="h-20" />
              <p className="font-bold text-slate-900 underline underline-offset-4">
                {signatoryName}
              </p>
              <p className="text-slate-700 font-mono text-xs">{signatoryNip}</p>
            </div>
          </div>
        </section>
    </>
  );

  return (
    <div className="space-y-6">
      {/* Toolbar Controls (Hidden on Print) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>Periode Laporan:</span>
            </div>
            <select
              value={selectedMonth}
              onChange={e => setSelectedMonth(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={String(idx)}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={e => setSelectedYear(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-600 font-mono"
            >
              {availableYears.map(y => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            {!useSampleData && (
              <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFilterScope('period')}
                  className={`px-3 py-1 rounded-md transition-colors whitespace-nowrap ${
                    filterScope === 'period'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Khusus {periodLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterScope('all')}
                  className={`px-3 py-1 rounded-md transition-colors whitespace-nowrap ${
                    filterScope === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Seluruh Basis Data
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowEditor(prev => !prev)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                showEditor
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showEditor ? 'Tutup Editor Laporan' : 'Sesuaikan Isi & Penandatangan'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportMonevCSV}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / Simpan PDF</span>
            </button>
          </div>
        </div>

        {/* Inline Editor for Official Details, Issues, and Strategies */}
        {showEditor && (
          <div className="pt-5 border-t border-slate-200 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Jabatan Penandatangan
                </label>
                <input
                  type="text"
                  value={signatoryTitle}
                  onChange={e => setSignatoryTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Nama Pejabat Penandatangan
                </label>
                <input
                  type="text"
                  value={signatoryName}
                  onChange={e => setSignatoryName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-600"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  NIP Penandatangan
                </label>
                <input
                  type="text"
                  value={signatoryNip}
                  onChange={e => setSignatoryNip(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-600 font-mono"
                />
              </div>
            </div>

            {/* Issues Editor */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">
                  Daftar Permasalahan ({issues.length})
                </label>
                <button
                  type="button"
                  onClick={() => setIssues(DEFAULT_ISSUES)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-blue-600 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Default
                </button>
              </div>
              <div className="space-y-2">
                {issues.map((item, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <span className="text-xs font-mono font-bold text-slate-400 pt-2 w-5">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={item}
                      onChange={e =>
                        setIssues(prev => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setIssues(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                      title="Hapus poin"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2 pl-7">
                  <input
                    type="text"
                    value={newIssueText}
                    onChange={e => setNewIssueText(e.target.value)}
                    placeholder="Tambah poin permasalahan baru..."
                    className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={handleAddIssue}
                    className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-700 flex items-center gap-1 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah
                  </button>
                </div>
              </div>
            </div>

            {/* Strategies Editor */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">
                  Matriks Rencana Strategi ({strategies.length})
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStrategies(DEFAULT_STRATEGIES)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-blue-600 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Default
                  </button>
                  <button
                    type="button"
                    onClick={handleAddStrategy}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah Baris Strategi
                  </button>
                </div>
              </div>
              <div className="space-y-2">
                {strategies.map((st, idx) => (
                  <div
                    key={st.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-lg border border-slate-200"
                  >
                    <div className="md:col-span-3">
                      <input
                        type="text"
                        value={st.issue}
                        onChange={e => handleUpdateStrategy(st.id, 'issue', e.target.value)}
                        placeholder={`Permasalahan ${idx + 1}`}
                        className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div className="md:col-span-5">
                      <input
                        type="text"
                        value={st.strategy}
                        onChange={e => handleUpdateStrategy(st.id, 'strategy', e.target.value)}
                        placeholder="Uraian rencana strategi"
                        className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <input
                        type="text"
                        value={st.timeline}
                        onChange={e => handleUpdateStrategy(st.id, 'timeline', e.target.value)}
                        placeholder="Target waktu"
                        className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                    </div>
                    <div className="md:col-span-2 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={st.pic}
                        onChange={e => handleUpdateStrategy(st.id, 'pic', e.target.value)}
                        placeholder="Penanggung jawab"
                        className="w-full bg-white border border-slate-200 rounded px-2.5 py-1.5 text-xs text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => setStrategies(prev => prev.filter(s => s.id !== st.id))}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                        title="Hapus baris"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* On-screen Official Document Preview */}
      <article className="bg-white border border-slate-200 rounded-xl shadow-sm max-w-[980px] mx-auto p-6 sm:p-10 md:p-12 text-slate-900 print:hidden">
        {reportDocumentContent}
      </article>

      {/* Isolated Direct-on-Body Portal for Reliable Multi-Page Printing */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="print-portal-root bg-white text-slate-900 w-full">
            {reportDocumentContent}
          </div>,
          document.body
        )}
    </div>
  );
};
