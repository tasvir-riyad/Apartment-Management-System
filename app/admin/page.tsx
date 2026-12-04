'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import Navbar from '@/components/Navbar';
import type { AdminDocItem } from '@/components/admin/DocumentViewerModal';

const ReceiptModal = dynamic(() => import('@/components/ReceiptModal'), { ssr: false });
const DocumentViewerModal = dynamic(() => import('@/components/admin/DocumentViewerModal'), {
  ssr: false,
});
const RentDetailsModal = dynamic(() => import('@/components/admin/RentDetailsModal'), {
  ssr: false,
});
import { useLanguage } from '@/contexts/LanguageContext';
import {
  LayoutDashboard,
  Building,
  Users,
  CheckCircle2,
  AlertTriangle,
  Plus,
  RefreshCw,
  Edit,
  Printer,
  Sliders,
  DollarSign,
  Phone,
  ShieldCheck,
  Lock,
  FileText,
  UserCheck,
  UserX,
  FileBadge,
  ArrowLeft,
  Upload,
  Eye,
  Trash2,
  Zap,
  Car,
  Send,
  Search,
  Wallet,
  History,
  Store,
} from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import {
  BENGALI_MONTHS,
  formatMonthLabelBn,
  formatUnitLabel,
  formatUnitShort,
  isShopUnit,
  normalizeWhatsAppPhone,
  sortFlatsSerially,
} from '@/lib/units';
import { toBanglaDigits } from '@/lib/numbers';

const DOC_TYPE_LABELS: Record<string, string> = {
  NID_FRONT: 'NID (সামনের অংশ)',
  NID_BACK: 'NID (পিছনের অংশ)',
  AGREEMENT: 'চুক্তিপত্র (Agreement)',
  POLICE_VERIFICATION: 'পুলিশ ভেরিফিকেশন',
  PHOTO: 'ভাড়াটিয়ার ছবি',
  OTHER: 'অন্যান্য নথি',
};

export default function AdminDashboardPage() {
  const { formatMoney } = useLanguage();
  const router = useRouter();

  // Authentication & session
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'dashboard' | 'building' | 'tenants'>('dashboard');

  // Data states
  const [floors, setFloors] = useState<any[]>([]);
  const [duesData, setDuesData] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [actionSuccess, setActionSuccess] = useState<string>('');

  // Dashboard overdue filter & Tenants filters
  const [overdueFilterMode, setOverdueFilterMode] = useState<'ALL' | 'CONFIRMED_DUE' | 'LEDGER_GAP'>('ALL');
  const [tenantSearch, setTenantSearch] = useState<string>('');
  const [tenantStatusFilter, setTenantStatusFilter] = useState<'ALL' | 'OCCUPIED' | 'VACANT' | 'DOCS'>('ALL');

  // Modals
  const [selectedReceipt, setSelectedReceipt] = useState<any>(null);
  const [viewingDoc, setViewingDoc] = useState<{ doc: AdminDocItem; unitLabel: string } | null>(null);

  // 1. Unified Flat Charges Edit Modal (Base Rent, Lift Fee, Current Bill, Parking Charge)
  const [chargeEditModalOpen, setChargeEditModalOpen] = useState(false);
  const [targetChargeFlat, setTargetChargeFlat] = useState<any>(null);
  const [chargeEditForm, setChargeEditForm] = useState({
    baseRent: '',
    liftFee: '',
    currentBill: '',
    parkingCharge: '',
  });

  // 2. Bulk Lift Fee (Dashboard Quick Control)
  const [bulkLiftMode, setBulkLiftMode] = useState<'ALL' | 'SELECTED'>('ALL');
  const [bulkLiftAction, setBulkLiftAction] = useState<'SET' | 'ADD'>('SET');
  const [bulkLiftFee, setBulkLiftFee] = useState<string>('500');
  const [selectedLiftFlatIds, setSelectedLiftFlatIds] = useState<string[]>([]);

  // 3. Extra / Hidden Charge (Dashboard Quick Control)
  const [extraChargeMode, setExtraChargeMode] = useState<'ALL' | 'SELECTED'>('ALL');
  const [extraChargeLabel, setExtraChargeLabel] = useState<string>('অতিরিক্ত সার্ভিস ও বিবিধ চার্জ');
  const [extraChargeAmount, setExtraChargeAmount] = useState<string>('500');
  const [selectedExtraFlatIds, setSelectedExtraFlatIds] = useState<string[]>([]);

  // 4. Invoice / Bill Report & Receipt Generator Modal
  const [billReportModalOpen, setBillReportModalOpen] = useState(false);
  const [billForm, setBillForm] = useState({
    flatId: '',
    tenantName: '',
    tenantPhone: '',
    day: '' as string, // Optional date!
    monthName: BENGALI_MONTHS[new Date().getMonth()] || 'ডিসেম্বর',
    year: new Date().getFullYear(),
    billingMonth: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    baseRent: '',
    liftFee: '',
    currentBill: '',
    parkingCharge: '',
    extraCharge: '',
    extraChargeLabel: 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
    applyExtraToAll: false,
    previousDue: '',
    paidAmount: '' as string,
    paymentMethod: 'CASH',
    referenceNo: '',
    adminNote: '',
    addRemainingToDue: true,
  });

  // 5. Manual বকেয়া & Payment Manager Modal
  const [dueModalOpen, setDueModalOpen] = useState(false);
  const [targetDueFlat, setTargetDueFlat] = useState<any>(null);
  const [dueAction, setDueAction] = useState<'ADD' | 'SET' | 'CLEAR_ALL' | 'PARTIAL'>('ADD');
  const [dueAmountInput, setDueAmountInput] = useState<string>('');
  const [dueNoteInput, setDueNoteInput] = useState<string>('');

  // 6. Rent Details Modal (Building View -> History from Move-in Date to Present)
  const [rentDetailsFlat, setRentDetailsFlat] = useState<any>(null);

  // 7. Tenant Edit & NID Details Modal
  const [tenantEditModalOpen, setTenantEditModalOpen] = useState(false);
  const [tenantEditForm, setTenantEditForm] = useState({
    tenantId: '',
    flatId: '',
    flatCode: '',
    flatLabel: '',
    fullNameBn: '',
    fullNameEn: '',
    phone: '',
    altPhone: '',
    nationalId: '',
    occupation: '',
    permanentAddress: '',
    familyMembersCount: 1,
    advanceAmount: '',
    moveInDate: '',
    isActive: true,
  });

  // 8. Tenant Document Upload Modal (For every flat, any file format)
  const [docUploadModalOpen, setDocUploadModalOpen] = useState(false);
  const [docUploadTarget, setDocUploadTarget] = useState<{ flat: any; tenant: any } | null>(null);
  const [docUploadFile, setDocUploadFile] = useState<File | null>(null);
  const [docUploadType, setDocUploadType] = useState<string>('NID_FRONT');
  const [docUploadNote, setDocUploadNote] = useState<string>('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  // 9. Secure "উঠা / নামা" Double Confirmation Modal
  const [occupancyConfirmModalOpen, setOccupancyConfirmModalOpen] = useState(false);
  const [targetTenantForOccupancy, setTargetTenantForOccupancy] = useState<any>(null);
  const [newOccupancyState, setNewOccupancyState] = useState<boolean>(true);

  // 10. Admin Password Verification Modal
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [passwordVerificationError, setPasswordVerificationError] = useState('');
  const [isVerifyingPassword, setIsVerifyingPassword] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    title: string;
    description: string;
    execute: () => Promise<void>;
  } | null>(null);

  const showToast = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(''), 6000);
  };

  const triggerActionWithPasswordConfirmation = (
    title: string,
    description: string,
    execute: () => Promise<void>
  ) => {
    setPendingAction({ title, description, execute });
    setConfirmPasswordInput('');
    setPasswordVerificationError('');
    setPasswordModalOpen(true);
  };

  const handleVerifyPasswordAndExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmPasswordInput) {
      setPasswordVerificationError('অনুগ্রহ করে অ্যাডমিন পাসওয়ার্ড লিখুন');
      return;
    }

    setIsVerifyingPassword(true);
    setPasswordVerificationError('');

    try {
      const res = await fetch('/api/auth/verify-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: confirmPasswordInput }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setPasswordVerificationError(
          data.error || 'ভুল পাসওয়ার্ড! সঠিক পাসওয়ার্ড দিয়ে নিশ্চিত করুন।'
        );
        setIsVerifyingPassword(false);
        return;
      }

      if (pendingAction) {
        const actionToRun = pendingAction.execute;
        setPasswordModalOpen(false);
        setPendingAction(null);
        setConfirmPasswordInput('');
        await actionToRun();
      }
    } catch {
      setPasswordVerificationError('সার্ভারে যোগাযোগ করা সম্ভব হয়নি');
    } finally {
      setIsVerifyingPassword(false);
    }
  };

  // Load administrative data via consolidated bootstrap endpoint
  const fetchData = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setIsRefreshing(true);
      try {
        const res = await fetch(`/api/admin/bootstrap${forceRefresh ? '?refresh=true' : ''}`);
        if (res.status === 401 || res.status === 403) {
          try {
            localStorage.removeItem('sayedi_admin_cache');
          } catch {}
          router.push('/login');
          return;
        }

        const data = await res.json();
        if (!data.success) {
          try {
            localStorage.removeItem('sayedi_admin_cache');
          } catch {}
          router.push('/login');
          return;
        }

        setCurrentUser(data.user);
        if (data.floors) setFloors(data.floors);
        if (data.duesData) setDuesData(data.duesData);
        if (data.payments) setPayments(data.payments);
        if (data.tenants) setTenants(data.tenants);
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchData(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchData]);

  // Reorganized Floors: strictly Level 1 to Level 8 ascending, flats serially ordered
  const orderedFloors = useMemo(() => {
    return [...floors]
      .filter((fl) => fl.level >= 1 && fl.level <= 8)
      .sort((a, b) => a.level - b.level)
      .map((fl) => ({
        ...fl,
        flats: sortFlatsSerially(fl.flats || []),
      }));
  }, [floors]);

  const allFlats = useMemo(
    () => orderedFloors.flatMap((floor) => (floor.flats || []).map((f: any) => ({ ...f, floor }))),
    [orderedFloors]
  );

  const serialFlats = useMemo(() => sortFlatsSerially(allFlats), [allFlats]);
  const rentableFlats = useMemo(() => serialFlats.filter((f) => f.type !== 'OWNER'), [serialFlats]);

  // Helper to resolve active tenant for any flat
  const getActiveTenantForFlat = useCallback(
    (flat: any) => {
      const fromLease = flat.leases?.find((l: any) => l.status === 'ACTIVE' && l.tenant?.isActive)?.tenant;
      if (fromLease) return fromLease;
      return tenants.find((t: any) => t.flatId === flat.id && t.isActive) || null;
    },
    [tenants]
  );

  // Keep RentDetailsModal flat synchronized with latest fetched flat
  const liveRentDetailsFlat = useMemo(() => {
    if (!rentDetailsFlat) return null;
    return allFlats.find((f) => f.id === rentDetailsFlat.id) || rentDetailsFlat;
  }, [rentDetailsFlat, allFlats]);

  // Dashboard Metrics (Strictly excluding "খালি (To Let)" units from প্রত্যাশিত পূর্ণ মাসিক ভাড়া!)
  const dashboardStats = useMemo(() => {
    let occupiedCount = 0;
    let vacantCount = 0;
    let shopCount = 0;
    let occupiedExpectedRent = 0;
    let occupiedBaseRentOnly = 0;
    let occupiedLiftTotal = 0;
    let fullCapacityRent = 0;
    let totalDue = 0;
    let dueAlertCount = 0;
    const dueFlats: { id: string; label: string; shortLabel: string; amount: number; flat: any }[] = [];
    const alertFlats: { id: string; label: string; shortLabel: string; amount: number; flat: any }[] = [];

    for (const flat of rentableFlats) {
      if (isShopUnit(flat)) shopCount++;
      const activeTenant = getActiveTenantForFlat(flat);
      const isOccupied = Boolean(activeTenant);
      const flatMonthly = Number(flat.baseRent || 0) + Number(flat.liftFee || 0);
      fullCapacityRent += flatMonthly;

      if (isOccupied) {
        occupiedCount++;
        occupiedExpectedRent += flatMonthly;
        occupiedBaseRentOnly += Number(flat.baseRent || 0);
        occupiedLiftTotal += Number(flat.liftFee || 0);
      } else {
        vacantCount++;
      }

      const dueItem = duesData?.flats?.find((df: any) => df.flatId === flat.id);
      const dueVal = Number(dueItem?.totalDue ?? flat.manualDue ?? 0);
      totalDue += dueVal;
      if (dueVal > 0) {
        dueFlats.push({
          id: flat.id,
          label: formatUnitLabel(flat, 'bn'),
          shortLabel: formatUnitShort(flat, 'bn'),
          amount: dueVal,
          flat,
        });
      }
      const alertVal = Number(flat.pendingDueAlert || 0);
      if (alertVal > 0) {
        dueAlertCount++;
        alertFlats.push({
          id: flat.id,
          label: formatUnitLabel(flat, 'bn'),
          shortLabel: formatUnitShort(flat, 'bn'),
          amount: alertVal,
          flat,
        });
      }
    }

    return {
      totalUnits: allFlats.length,
      rentableCount: rentableFlats.length,
      shopCount,
      occupiedCount,
      vacantCount,
      occupiedExpectedRent,
      occupiedBaseRentOnly,
      occupiedLiftTotal,
      fullCapacityRent,
      totalDue: Math.max(totalDue, duesData?.summary?.totalDueOverall || 0),
      dueAlertCount,
      dueFlats,
      alertFlats,
    };
  }, [allFlats, rentableFlats, duesData, getActiveTenantForFlat]);

  // Units/tenants overdue for MORE THAN 2 MONTHS (tracked cleanly from current cycle 2026-12 onward, or confirmed manual due > 2 months)
  const overdueMoreThanTwoMonths = useMemo(() => {
    const LEDGER_TRACKING_START = '2026-12';
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const currentMonthStr = `${curYear}-${String(curMonth).padStart(2, '0')}`;

    const items: {
      flat: any;
      tenant: any;
      dueAmount: number;
      monthlyRate: number;
      unpaidMonths: string[];
      unpaidMonthLabels: string[];
      overdueMonthsCount: number;
      kind: 'CONFIRMED_DUE' | 'LEDGER_GAP';
    }[] = [];

    for (const flat of rentableFlats) {
      const activeTenant = getActiveTenantForFlat(flat);
      const dueItem = duesData?.flats?.find((df: any) => df.flatId === flat.id);
      const dueAmount = Number(flat.manualDue ?? dueItem?.totalDue ?? 0);
      const monthlyRate =
        Number(flat.baseRent || 0) +
        Number(flat.liftFee || 0) +
        Number(flat.currentBill || 0) +
        Number(flat.parkingCharge || 0);

      const unpaidMonths: string[] = [];
      if (activeTenant?.moveInDate) {
        const d = new Date(activeTenant.moveInDate);
        if (!isNaN(d.getTime())) {
          const moveInMonthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          const startMonthStr =
            moveInMonthStr > LEDGER_TRACKING_START ? moveInMonthStr : LEDGER_TRACKING_START;

          if (startMonthStr <= currentMonthStr) {
            const flatPayments = payments.filter((p) => p.flatId === flat.id && !p.isDeleted);
            const [startY, startM] = startMonthStr.split('-').map(Number);
            let y = startY;
            let m = startM;
            let guard = 0;
            while ((y < curYear || (y === curYear && m <= curMonth)) && guard < 48) {
              const mStr = `${y}-${String(m).padStart(2, '0')}`;
              const monthPays = flatPayments.filter((p) => p.month === mStr);
              const hasRemaining = monthPays.some((mp) => Number(mp.remainingAmount ?? 0) > 0);
              if (monthPays.length === 0 || hasRemaining) {
                unpaidMonths.push(mStr);
              }
              m++;
              if (m > 12) {
                m = 1;
                y++;
              }
              guard++;
            }
          }
        }
      }

      const equivalentDueMonths =
        dueAmount > 0 && monthlyRate > 0 ? Math.floor(dueAmount / monthlyRate) + (dueAmount % monthlyRate > 0 ? 1 : 0) : 0;
      const dueExceedsTwoMonthsRent = dueAmount > 0 && monthlyRate > 0 && dueAmount > monthlyRate * 2;
      const overdueMonthsCount = Math.max(unpaidMonths.length, equivalentDueMonths);

      const qualifiesConfirmedDue = dueAmount > 0 && (dueExceedsTwoMonthsRent || unpaidMonths.length > 2);
      const qualifiesLedgerGap = Boolean(activeTenant) && unpaidMonths.length > 2;

      if (!qualifiesConfirmedDue && !qualifiesLedgerGap) continue;

      items.push({
        flat,
        tenant: activeTenant,
        dueAmount,
        monthlyRate,
        unpaidMonths,
        unpaidMonthLabels: unpaidMonths.map((ms) => formatMonthLabelBn(ms)),
        overdueMonthsCount,
        kind: dueAmount > 0 ? 'CONFIRMED_DUE' : 'LEDGER_GAP',
      });
    }

    return items.sort((a, b) => {
      if (b.dueAmount !== a.dueAmount) return b.dueAmount - a.dueAmount;
      return b.overdueMonthsCount - a.overdueMonthsCount;
    });
  }, [rentableFlats, duesData, payments, getActiveTenantForFlat]);

  const filteredOverdueList = useMemo(() => {
    if (overdueFilterMode === 'ALL') return overdueMoreThanTwoMonths;
    return overdueMoreThanTwoMonths.filter((item) => item.kind === overdueFilterMode);
  }, [overdueMoreThanTwoMonths, overdueFilterMode]);

  const handleSendOverdueReminder = (item: {
    flat: any;
    tenant: any;
    dueAmount: number;
    unpaidMonthLabels: string[];
    overdueMonthsCount: number;
  }) => {
    const unitLabel = formatUnitLabel(item.flat, 'bn');
    const waPhone = normalizeWhatsAppPhone(item.tenant?.phone);
    const monthsPreview =
      item.unpaidMonthLabels.length > 0
        ? item.unpaidMonthLabels.slice(0, 6).join(', ')
        : `${toBanglaDigits(item.overdueMonthsCount)} মাস`;
    const msg = [
      `🏢 *সাঈদী টাওয়ার — বকেয়া ভাড়া পরিশোধের অনুরোধ*`,
      `ইউনিট: *${unitLabel}*`,
      `সম্মানিত ভাড়াটিয়া: *${item.tenant?.fullNameBn || 'বাসিন্দা'}*`,
      `অপরিশোধিত সময়কাল: *${toBanglaDigits(item.overdueMonthsCount)} মাস* (${monthsPreview})`,
      ...(item.dueAmount > 0 ? [`মোট বকেয়া: *${formatMoney(item.dueAmount)}*`] : []),
      ``,
      `অনুগ্রহ করে দ্রুত আপনার বকেয়া ভাড়া পরিশোধ করার জন্য অনুরোধ করা যাচ্ছে।`,
      `সাঈদী টাওয়ার প্রশাসন • 01632-443446`,
    ].join('\n');
    const waUrl = waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // Helper: Get latest payment for a flat (for direct Send to Mobile button)
  const getLatestPaymentForFlat = (flatId: string) => {
    return payments.find((p) => p.flatId === flatId && !p.isDeleted) || null;
  };

  const toNumStr = (val: unknown) => {
    const num = Number(val || 0);
    return num === 0 ? '' : String(num);
  };

  // Handler: Open Unified Charges Edit Modal
  const openChargeEditModal = (flat: any) => {
    setTargetChargeFlat(flat);
    setChargeEditForm({
      baseRent: toNumStr(flat.baseRent),
      liftFee: toNumStr(flat.liftFee),
      currentBill: toNumStr(flat.currentBill),
      parkingCharge: toNumStr(flat.parkingCharge),
    });
    setChargeEditModalOpen(true);
  };

  const handleSaveUnitCharges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetChargeFlat) return;
    const unitTitle = formatUnitLabel(targetChargeFlat, 'bn');

    triggerActionWithPasswordConfirmation(
      'ভাড়া ও চার্জ পরিবর্তন নিশ্চিতকরণ',
      `${unitTitle} এর মূল ভাড়া (৳${Number(chargeEditForm.baseRent || 0).toLocaleString('en-IN')}), লিফট ফি, কারেন্ট বিল ও পার্কিং চার্জ হালনাগাদ করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch('/api/flats', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: targetChargeFlat.id,
              baseRent: Number(chargeEditForm.baseRent || 0),
              liftFee: Number(chargeEditForm.liftFee || 0),
              currentBill: Number(chargeEditForm.currentBill || 0),
              parkingCharge: Number(chargeEditForm.parkingCharge || 0),
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setChargeEditModalOpen(false);
            showToast(
              `${unitTitle} এর ভাড়া ও চার্জসমূহ সফলভাবে হালনাগাদ হয়েছে এবং মূল ওয়েবসাইটে প্রকাশিত হয়েছে।`
            );
            await fetchData(true);
          } else {
            alert(data.error || 'চার্জ পরিবর্তন ব্যর্থ হয়েছে');
          }
        } catch {
          alert('সার্ভারে যোগাযোগ করা সম্ভব হয়নি');
        }
      }
    );
  };

  // Handler: Apply Bulk / Selected Lift Fee
  const handleApplyLiftFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkLiftMode === 'SELECTED' && selectedLiftFlatIds.length === 0) {
      alert('অনুগ্রহ করে অন্তত একটি ইউনিট নির্বাচন করুন');
      return;
    }

    triggerActionWithPasswordConfirmation(
      'সার্বিক লিফট ফি প্রয়োগ নিশ্চিতকরণ',
      `এককালীন লিফট ফি ৳${Number(bulkLiftFee).toLocaleString('en-IN')} প্রয়োগ করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch('/api/flats/lift-fee/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: bulkLiftMode,
              flatIds: bulkLiftMode === 'SELECTED' ? selectedLiftFlatIds : undefined,
              liftFee: Number(bulkLiftFee),
              action: bulkLiftAction,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setSelectedLiftFlatIds([]);
            showToast(data.message);
            await fetchData(true);
          } else {
            alert(data.error || 'লিফট চার্জ প্রয়োগ ব্যর্থ হয়েছে');
          }
        } catch {
          alert('সার্ভারে সংযোগে ত্রুটি');
        }
      }
    );
  };

  // Handler: Apply Extra / Hidden Charge
  const handleApplyExtraCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (extraChargeMode === 'SELECTED' && selectedExtraFlatIds.length === 0) {
      alert('অনুগ্রহ করে অন্তত একটি ইউনিট নির্বাচন করুন');
      return;
    }

    triggerActionWithPasswordConfirmation(
      'অতিরিক্ত চার্জ যোগ করার নিশ্চিতকরণ',
      `চার্জ "${extraChargeLabel}" (৳${Number(extraChargeAmount).toLocaleString('en-IN')}) প্রয়োগ করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch('/api/charges/extra', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: extraChargeMode,
              flatIds: extraChargeMode === 'SELECTED' ? selectedExtraFlatIds : undefined,
              amount: Number(extraChargeAmount),
              label: extraChargeLabel,
              category: 'SERVICE',
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setSelectedExtraFlatIds([]);
            showToast(data.message);
            await fetchData(true);
          } else {
            alert(data.error || 'অতিরিক্ত চার্জ প্রয়োগ ব্যর্থ হয়েছে');
          }
        } catch {
          alert('সার্ভারে সংযোগে ত্রুটি');
        }
      }
    );
  };

  // Handler: Open Invoice / Bill Report Modal (Auto-fills from Tenants & NID + Building View charges!)
  const openBillReportModal = (flat?: any) => {
    const target = flat || rentableFlats[0];
    if (!target) return;

    const activeTenant = getActiveTenantForFlat(target);
    const existingDueItem = duesData?.flats?.find((df: any) => df.flatId === target.id);
    const currentDue = Number(target.manualDue ?? existingDueItem?.totalDue ?? 0);

    const now = new Date();
    const monthIdx = now.getMonth();
    const todayMonthName = BENGALI_MONTHS[monthIdx] || 'ডিসেম্বর';
    const todayYear = now.getFullYear();
    const monthStr = `${todayYear}-${String(monthIdx + 1).padStart(2, '0')}`;

    const base = Number(target.baseRent || 0);
    const lift = Number(target.liftFee || 0);
    const currBill = Number(target.currentBill || 0);
    const parkCharge = Number(target.parkingCharge || 0);
    const total = base + lift + currBill + parkCharge + currentDue;

    setBillForm({
      flatId: target.id,
      tenantName: activeTenant?.fullNameBn || activeTenant?.fullNameEn || '',
      tenantPhone: activeTenant?.phone || '',
      day: String(now.getDate()),
      monthName: todayMonthName,
      year: todayYear,
      billingMonth: monthStr,
      baseRent: toNumStr(base),
      liftFee: toNumStr(lift),
      currentBill: toNumStr(currBill),
      parkingCharge: toNumStr(parkCharge),
      extraCharge: '',
      extraChargeLabel: 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
      applyExtraToAll: false,
      previousDue: toNumStr(currentDue),
      paidAmount: String(total),
      paymentMethod: 'CASH',
      referenceNo: '',
      adminNote: '',
      addRemainingToDue: true,
    });
    setBillReportModalOpen(true);
  };

  // Handler: Flat change inside Invoice modal (auto-populates Tenants & NID details)
  const handleBillFlatChange = (newFlatId: string) => {
    const target = allFlats.find((f: any) => f.id === newFlatId);
    if (!target) return;

    const activeTenant = getActiveTenantForFlat(target);
    const existingDueItem = duesData?.flats?.find((df: any) => df.flatId === target.id);
    const currentDue = Number(target.manualDue ?? existingDueItem?.totalDue ?? 0);

    const base = Number(target.baseRent || 0);
    const lift = Number(target.liftFee || 0);
    const currBill = Number(target.currentBill || 0);
    const parkCharge = Number(target.parkingCharge || 0);
    const total = base + lift + currBill + parkCharge + Number(billForm.extraCharge || 0) + currentDue;

    setBillForm((prev) => ({
      ...prev,
      flatId: target.id,
      tenantName: activeTenant?.fullNameBn || activeTenant?.fullNameEn || '',
      tenantPhone: activeTenant?.phone || '',
      baseRent: toNumStr(base),
      liftFee: toNumStr(lift),
      currentBill: toNumStr(currBill),
      parkingCharge: toNumStr(parkCharge),
      previousDue: toNumStr(currentDue),
      paidAmount: String(total),
    }));
  };

  // Handler: Submit Invoice & Generate Receipt
  const handleGenerateCustomBillAndReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (billForm.paidAmount === '' || isNaN(Number(billForm.paidAmount))) {
      alert('প্রাপ্ত / পরিশোধিত টাকার পরিমাণ দেওয়া বাধ্যতামূলক');
      return;
    }

    const targetFlat = serialFlats.find((f: any) => f.id === billForm.flatId);
    const unitTitle = formatUnitLabel(targetFlat, 'bn');
    const mIdx = Math.max(0, BENGALI_MONTHS.indexOf(billForm.monthName));
    const derivedBillingMonth = `${billForm.year}-${String(mIdx + 1).padStart(2, '0')}`;

    triggerActionWithPasswordConfirmation(
      'ইনভয়েস ও অফিসিয়াল রিসিট তৈরি নিশ্চিতকরণ',
      `${unitTitle} এর জন্য ৳${Number(billForm.paidAmount).toLocaleString('en-IN')} জমার অফিসিয়াল ইনভয়েস ও রিসিট অনুমোদনে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch('/api/bills/generate-receipt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...billForm,
              baseRent: Number(billForm.baseRent || 0),
              liftFee: Number(billForm.liftFee || 0),
              currentBill: Number(billForm.currentBill || 0),
              parkingCharge: Number(billForm.parkingCharge || 0),
              extraCharge: Number(billForm.extraCharge || 0),
              previousDue: Number(billForm.previousDue || 0),
              day: billForm.day ? Number(billForm.day) : null,
              billingMonth: derivedBillingMonth,
              paidAmount: Number(billForm.paidAmount),
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setBillReportModalOpen(false);
            if (data.receipt) {
              setSelectedReceipt(data.receipt);
            } else if (data.receiptNo) {
              const receiptRes = await fetch(`/api/receipts/${data.receiptNo}`);
              const receiptJson = await receiptRes.json();
              if (receiptJson.success) {
                setSelectedReceipt(receiptJson.receipt);
              }
            }
            showToast(
              data.dueAlertMessage
                ? `${data.message} ⚠️ ${data.dueAlertMessage}`
                : `ইনভয়েস ও মানি রিসিট সফলভাবে তৈরি হয়েছে! রসিদ নং: ${data.receiptNo}`
            );
            await fetchData(true);
          } else {
            alert(data.error || 'রসিদ তৈরিতে সমস্যা হয়েছে');
          }
        } catch {
          alert('সার্ভারে যোগাযোগ করা যায়নি');
        }
      }
    );
  };

  // Handler: Open Manual বকেয়া Modal
  const openDueModal = (flat: any) => {
    const existingDueItem = duesData?.flats?.find((df: any) => df.flatId === flat.id);
    const currentDue = Number(flat.manualDue ?? existingDueItem?.totalDue ?? 0);
    const alertAmt = Number(flat.pendingDueAlert || 0);

    setTargetDueFlat(flat);
    setDueAction(alertAmt > 0 && currentDue === 0 ? 'ADD' : currentDue > 0 ? 'PARTIAL' : 'ADD');
    setDueAmountInput(toNumStr(alertAmt > 0 && currentDue === 0 ? alertAmt : currentDue));
    setDueNoteInput('');
    setDueModalOpen(true);
  };

  const handleDueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDueFlat) return;
    const unitTitle = formatUnitLabel(targetDueFlat, 'bn');

    const actionLabels: Record<string, string> = {
      ADD: `বকেয়াতে ৳${Number(dueAmountInput).toLocaleString('en-IN')} যোগ`,
      SET: `বকেয়া ম্যানুয়ালি ৳${Number(dueAmountInput).toLocaleString('en-IN')} নির্ধারণ`,
      CLEAR_ALL: 'সম্পূর্ণ বকেয়া পরিশোধ (Clear All)',
      PARTIAL: `বকেয়া থেকে ৳${Number(dueAmountInput).toLocaleString('en-IN')} পরিশোধ`,
    };

    triggerActionWithPasswordConfirmation(
      'বকেয়া ব্যবস্থাপনা নিশ্চিতকরণ',
      `${unitTitle} এর ${actionLabels[dueAction]} নিশ্চিত করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          let res: Response;
          if (dueAction === 'CLEAR_ALL' || dueAction === 'PARTIAL') {
            res = await fetch('/api/dues/clear', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                flatId: targetDueFlat.id,
                action: dueAction,
                amount: dueAction === 'PARTIAL' ? Number(dueAmountInput) : undefined,
                note: dueNoteInput,
              }),
            });
          } else {
            res = await fetch('/api/dues/manual', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                flatId: targetDueFlat.id,
                action: dueAction,
                amount: Number(dueAmountInput),
                note: dueNoteInput,
              }),
            });
          }

          const data = await res.json();
          if (res.ok) {
            setDueModalOpen(false);
            showToast(data.message);
            await fetchData(true);
          } else {
            alert(data.error || 'বকেয়া আপডেট ব্যর্থ হয়েছে');
          }
        } catch {
          alert('সার্ভারে সমস্যা হয়েছে');
        }
      }
    );
  };

  const handleDismissDueAlert = (flat: any) => {
    triggerActionWithPasswordConfirmation(
      'বকেয়া নোটিশ নিষ্পত্তি',
      `${formatUnitLabel(flat, 'bn')} এর অবশিষ্ট বকেয়া নোটিশটি বন্ধ করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        const res = await fetch('/api/dues/manual', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ flatId: flat.id, action: 'DISMISS_ALERT' }),
        });
        const data = await res.json();
        if (res.ok) {
          showToast(data.message);
          await fetchData(true);
        }
      }
    );
  };

  // Handler: Open Tenant Edit Modal
  const openTenantEditModal = (flat: any) => {
    const activeLease = flat.leases?.find((l: any) => l.status === 'ACTIVE' && l.tenant?.isActive);
    const existingTenant =
      activeLease?.tenant || tenants.find((t: any) => t.flatId === flat.id && t.isActive);
    const existingAdvance =
      existingTenant?.advanceAmount ??
      activeLease?.securityDeposit ??
      existingTenant?.leases?.[0]?.securityDeposit;

    if (existingTenant && existingTenant.isActive) {
      setTenantEditForm({
        tenantId: existingTenant.id,
        flatId: flat.id,
        flatCode: flat.code,
        flatLabel: formatUnitLabel(flat, 'bn'),
        fullNameBn: existingTenant.fullNameBn || '',
        fullNameEn: existingTenant.fullNameEn || '',
        phone: existingTenant.phone || '',
        altPhone: existingTenant.altPhone || '',
        nationalId: existingTenant.nationalId || '',
        occupation: existingTenant.occupation || '',
        permanentAddress: existingTenant.permanentAddress || '',
        familyMembersCount: existingTenant.familyMembersCount || 1,
        advanceAmount:
          existingAdvance !== undefined && existingAdvance !== null
            ? String(existingAdvance)
            : '',
        moveInDate: existingTenant.moveInDate
          ? new Date(existingTenant.moveInDate).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        isActive: true,
      });
    } else {
      setTenantEditForm({
        tenantId: '',
        flatId: flat.id,
        flatCode: flat.code,
        flatLabel: formatUnitLabel(flat, 'bn'),
        fullNameBn: '',
        fullNameEn: '',
        phone: '',
        altPhone: '',
        nationalId: '',
        occupation: '',
        permanentAddress: '',
        familyMembersCount: 1,
        advanceAmount: '',
        moveInDate: new Date().toISOString().slice(0, 10),
        isActive: true,
      });
    }
    setTenantEditModalOpen(true);
  };

  // Handler: Save Tenant & NID Details
  const handleSaveTenantDetails = async (e: React.FormEvent) => {
    e.preventDefault();

    triggerActionWithPasswordConfirmation(
      'ভাড়াটিয়া ও এনআইডি তথ্য সংরক্ষণ নিশ্চিতকরণ',
      `${tenantEditForm.flatLabel || tenantEditForm.flatCode} এর ভাড়াটিয়া, অগ্রিম জামানত, ওঠার তারিখ ও এনআইডি বিবরণ সংরক্ষণ করতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch('/api/tenants', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(tenantEditForm),
          });
          const data = await res.json();
          if (res.ok) {
            setTenantEditModalOpen(false);
            showToast(
              `${tenantEditForm.flatLabel || tenantEditForm.flatCode} এর ভাড়াটিয়া ও এনআইডি তথ্য স্থায়ীভাবে সংরক্ষিত হয়েছে।`
            );
            await fetchData(true);
          } else {
            alert(data.error || 'ভাড়াটিয়ার তথ্য সংরক্ষণ ব্যর্থ হয়েছে');
          }
        } catch {
          alert('সার্ভারে সমস্যা হয়েছে');
        }
      }
    );
  };

  // Handler: Upload Tenant Document (Any format, saved safely in DB, Admin-only view)
  const openDocUploadModal = (flat: any, tenant: any) => {
    setDocUploadTarget({ flat, tenant });
    setDocUploadFile(null);
    setDocUploadType('NID_FRONT');
    setDocUploadNote('');
    setDocUploadModalOpen(true);
  };

  const handleUploadDocumentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUploadTarget || !docUploadFile) {
      alert('অনুগ্রহ করে আপলোডের জন্য একটি ফাইল নির্বাচন করুন');
      return;
    }

    setIsUploadingDoc(true);
    try {
      const formData = new FormData();
      formData.append('file', docUploadFile);
      formData.append('flatId', docUploadTarget.flat.id);
      if (docUploadTarget.tenant?.id) {
        formData.append('tenantId', docUploadTarget.tenant.id);
      }
      formData.append('type', docUploadType);
      if (docUploadNote.trim()) {
        formData.append('reviewNote', docUploadNote.trim());
      }

      const res = await fetch('/api/documents', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setDocUploadModalOpen(false);
        setDocUploadFile(null);
        showToast(data.message || 'নথি সফলভাবে নিরাপদভাবে সংরক্ষিত হয়েছে।');
        await fetchData(true);
      } else {
        alert(data.error || 'নথি আপলোড ব্যর্থ হয়েছে');
      }
    } catch {
      alert('ফাইল আপলোডের সময় সার্ভারে সমস্যা হয়েছে');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDeleteDocument = (doc: AdminDocItem, unitLabel: string) => {
    triggerActionWithPasswordConfirmation(
      'সংযুক্ত নথি অপসারণ নিশ্চিতকরণ',
      `${unitLabel} এর নথি "${doc.fileName}" স্থায়ীভাবে মুছে ফেলতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch(`/api/documents/${doc.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok) {
            showToast(data.message || 'নথি মুছে ফেলা হয়েছে।');
            await fetchData(true);
          } else {
            alert(data.error || 'নথি মোছা যায়নি');
          }
        } catch {
          alert('সার্ভারে সমস্যা হয়েছে');
        }
      }
    );
  };

  // Handler: Trigger Double Confirmation for "উঠা / নামা"
  const requestOccupancyChange = (tenant: any, newStatus: boolean, flat?: any) => {
    const resolvedTenant = flat
      ? { ...tenant, flatId: tenant?.flatId || flat.id, flatCode: flat.code, flat }
      : tenant;
    setTargetTenantForOccupancy(resolvedTenant);
    setNewOccupancyState(newStatus);
    setOccupancyConfirmModalOpen(true);
  };

  const executeOccupancyChange = async () => {
    if (!targetTenantForOccupancy) return;

    const isVacating = !newOccupancyState;
    const flatLabel = formatUnitLabel(
      targetTenantForOccupancy.flat || { code: targetTenantForOccupancy.flatCode },
      'bn'
    );
    const actionTitle = isVacating
      ? 'ভাড়াটিয়া নামা ও তথ্য অপসারণ নিশ্চিতকরণ'
      : 'ভাড়াটিয়া উঠা নিশ্চিতকরণ';
    const actionDesc = isVacating
      ? `${flatLabel} এর পূর্ববর্তী ভাড়াটিয়ার সংরক্ষিত তথ্য, নথি ও অগ্রিম জামানত সম্পূর্ণ মুছে খালি (VACANT) করতে অ্যাডমিন পাসওয়ার্ড দিন।`
      : `${flatLabel} এর ভাড়াটিয়ার স্ট্যাটাস 'উঠা (বর্তমান)' সক্রিয় করতে অ্যাডমিন পাসওয়ার্ড দিন।`;

    triggerActionWithPasswordConfirmation(actionTitle, actionDesc, async () => {
      try {
        if (!newOccupancyState) {
          const res = await fetch('/api/tenants', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tenantId: targetTenantForOccupancy.id,
              flatId: targetTenantForOccupancy.flatId,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setOccupancyConfirmModalOpen(false);
            showToast(
              `${flatLabel} এর পূর্ববর্তী ভাড়াটিয়ার সংরক্ষিত তথ্য মুছে ফেলা হয়েছে এবং ইউনিটটি খালি করা হয়েছে।`
            );
            await fetchData(true);
          } else {
            alert(data.error || 'স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে');
          }
        } else {
          const res = await fetch('/api/tenants', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tenantId: targetTenantForOccupancy.id,
              flatId: targetTenantForOccupancy.flatId,
              isActive: true,
              moveInDate: new Date().toISOString(),
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setOccupancyConfirmModalOpen(false);
            showToast(`${flatLabel} এর ভাড়াটিয়ার স্ট্যাটাস 'উঠা (বর্তমান)' হিসেবে সক্রিয় হয়েছে।`);
            await fetchData(true);
          } else {
            alert(data.error || 'স্ট্যাটাস পরিবর্তন ব্যর্থ হয়েছে');
          }
        }
      } catch {
        alert('সার্ভারে সমস্যা হয়েছে');
      }
    });
  };

  // Handler: View Receipt
  const handleViewReceipt = async (receiptNo: string) => {
    try {
      const res = await fetch(`/api/receipts/${receiptNo}`);
      const data = await res.json();
      if (data.success) {
        setSelectedReceipt(data.receipt);
      } else {
        alert('রসিদ খুঁজে পাওয়া যায়নি');
      }
    } catch {
      alert('রসিদ খুঁজে পাওয়া যায়নি');
    }
  };

  // Handler: Quick Send Latest Invoice directly to Flat's Added Mobile Number
  const handleQuickSendFlatInvoice = async (flat: any) => {
    const activeTenant = getActiveTenantForFlat(flat);
    const latestPayment = getLatestPaymentForFlat(flat.id);

    if (latestPayment) {
      try {
        const res = await fetch(`/api/receipts/${latestPayment.receiptNo}`);
        const data = await res.json();
        if (data.success) {
          // Ensure latest phone from Tenants & NID is pre-filled if missing on receipt
          setSelectedReceipt({
            ...data.receipt,
            tenantPhone: data.receipt.tenantPhone || activeTenant?.phone || '',
            tenantNameBn: data.receipt.tenantNameBn || activeTenant?.fullNameBn || '',
          });
          return;
        }
      } catch {}
    }

    // No previous receipt yet — open Invoice modal pre-filled to generate & send
    openBillReportModal(flat);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center text-slate-700 font-bold gap-3">
        <RefreshCw className="w-8 h-8 animate-spin text-blue-900" />
        <p className="text-sm">সাঈদী টাওয়ার অ্যাডমিন কন্ট্রোল প্যানেল লোড হচ্ছে...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 font-sans safe-pb">
      <Navbar user={currentUser} />

      {/* Top Header & Smooth Back Navigation Bar (Organized Single-Home Layout) */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-8 py-3 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition shadow-xs min-h-[40px] shrink-0"
                title="মূল ওয়েবসাইটে ফিরে যান"
              >
                <ArrowLeft className="w-4 h-4 text-amber-300" />
                <span className="sm:hidden">হোম</span>
                <span className="hidden sm:inline">মূল ওয়েবসাইট</span>
              </Link>

              <div className="h-6 w-px bg-slate-200 hidden sm:block shrink-0"></div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-blue-900 text-white font-bold text-[10px] sm:text-[11px] shrink-0">
                    অ্যাডমিন প্যানেল
                  </span>
                  <h2 className="text-sm sm:text-base lg:text-lg font-black text-slate-900 truncate">
                    সাঈদী টাওয়ার কন্ট্রোল
                  </h2>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 truncate hidden md:block">
                  লোহাগাড়া, চট্টগ্রাম • লেভেল ১ থেকে ৮ ({toBanglaDigits(dashboardStats.totalUnits)} ইউনিট • ফ্ল্যাট ও দোকান)
                </p>
              </div>
            </div>

            {/* Mobile-only compact refresh button on Row 1 */}
            <button
              type="button"
              onClick={() => fetchData(true)}
              disabled={isRefreshing}
              className="sm:hidden inline-flex items-center justify-center p-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl border border-slate-300 transition cursor-pointer min-h-[40px] min-w-[40px] shrink-0"
              title="সর্বশেষ ডাটা রিফ্রেশ করুন"
              aria-label="ডাটা রিফ্রেশ"
            >
              <RefreshCw className={`w-4 h-4 text-blue-900 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => fetchData(true)}
              disabled={isRefreshing}
              className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl border border-slate-300 transition cursor-pointer min-h-[42px]"
              title="সর্বশেষ ডাটা রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-4 h-4 text-blue-900 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>রিফ্রেশ</span>
            </button>
            <button
              onClick={() => openBillReportModal()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs sm:text-sm font-black rounded-xl transition shadow-xs cursor-pointer min-h-[42px]"
            >
              <FileText className="w-4 h-4" />
              <span>ভাড়ার রশিদ তৈরি</span>
            </button>
          </div>
        </div>
      </div>

      {/* Action Success Alert Banner */}
      {actionSuccess && (
        <div className="bg-emerald-700 text-white px-4 py-2.5 shadow text-xs sm:text-sm font-bold text-center flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Clean 3-Tab Navigation Bar */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-40 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-8 flex overflow-x-auto gap-1.5 sm:gap-2 py-2 text-xs font-bold scrollbar-none">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-3 sm:px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition cursor-pointer min-h-[42px] flex-1 sm:flex-initial shrink-0 ${
              activeTab === 'dashboard'
                ? 'bg-blue-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="sm:hidden">১. ড্যাশবোর্ড</span>
            <span className="hidden sm:inline">১. ড্যাশবোর্ড ও কুইক কন্ট্রোল (Dashboard)</span>
          </button>

          <button
            onClick={() => setActiveTab('building')}
            className={`px-3 sm:px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition cursor-pointer min-h-[42px] flex-1 sm:flex-initial shrink-0 ${
              activeTab === 'building'
                ? 'bg-blue-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Building className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="sm:hidden">২. বিল্ডিং ভিউ</span>
            <span className="hidden sm:inline">২. বিল্ডিং ভিউ — Level 1 থেকে Level 8</span>
          </button>

          <button
            onClick={() => setActiveTab('tenants')}
            className={`px-3 sm:px-4 py-2.5 rounded-xl flex items-center justify-center gap-1.5 sm:gap-2 whitespace-nowrap transition cursor-pointer min-h-[42px] flex-1 sm:flex-initial shrink-0 ${
              activeTab === 'tenants'
                ? 'bg-blue-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="sm:hidden">৩. ভাড়াটিয়া ও নথি</span>
            <span className="hidden sm:inline">৩. ভাড়াটিয়া ও নথি (Tenants &amp; NID • Level 1–8)</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-3 sm:px-8 py-4 sm:py-8 w-full flex-1">
        {/* ========================================================================= */}
        {/* TAB 1: ড্যাশবোর্ড ও কুইক কন্ট্রোল (REORGANIZED DASHBOARD)                 */}
        {/* ========================================================================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6 sm:space-y-8">
            {/* Top Executive KPI Stat Cards (3 Clean Cards) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Card 1: Unit Overview */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-500 block">মোট ইউনিট</span>
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 mt-1 block">
                    {toBanglaDigits(dashboardStats.totalUnits)} টি ইউনিট
                  </span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                    ভাড়া হয়েছে: {toBanglaDigits(dashboardStats.occupiedCount)}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200">
                    খালি (To Let): {toBanglaDigits(dashboardStats.vacantCount)}
                  </span>
                </div>
              </div>

              {/* Card 2: প্রত্যাশিত পূর্ণ মাসিক ভাড়া (Strictly Occupied Units Only!) */}
              <div className="bg-gradient-to-br from-blue-950 to-[#1E3A8A] text-white p-5 rounded-2xl border border-blue-900 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-200 block">
                      প্রত্যাশিত পূর্ণ মাসিক ভাড়া
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                      শুধু ভাড়া হওয়া ইউনিট
                    </span>
                  </div>
                  <span className="text-2xl sm:text-3xl font-black text-white mt-1 block font-mono">
                    {formatMoney(dashboardStats.occupiedExpectedRent)}
                  </span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/15 text-[11px] text-blue-100 space-y-0.5">
                  <span className="block font-semibold">
                    {toBanglaDigits(dashboardStats.occupiedCount)}টি সক্রিয় ভাড়াটিয়ার মাসিক মোট ({toBanglaDigits(dashboardStats.vacantCount)}টি খালি ইউনিট বাদে)
                  </span>
                  <span className="block text-[10px] text-blue-300">
                    সকল {toBanglaDigits(dashboardStats.rentableCount)} ইউনিট ভাড়া হলে: {formatMoney(dashboardStats.fullCapacityRent)}
                  </span>
                </div>
              </div>

              {/* Card 3: Total Pending বকেয়া (Shows exact flat(s) with due) */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between sm:col-span-2 lg:col-span-1">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-500 block">বর্তমান মোট বকেয়া (Due)</span>
                    {dashboardStats.dueFlats.length > 0 && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-red-100 text-red-800 border border-red-200">
                        {toBanglaDigits(dashboardStats.dueFlats.length)}টি ইউনিট
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-2xl sm:text-3xl font-black mt-1 block font-mono ${
                      dashboardStats.totalDue > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatMoney(dashboardStats.totalDue)}
                  </span>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] font-semibold space-y-1.5">
                  {dashboardStats.dueFlats.length > 0 ? (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-slate-500 block">
                        যে ইউনিটগুলোতে বকেয়া আছে (ক্লিক করে সমন্বয় করুন):
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                        {dashboardStats.dueFlats.map((df) => (
                          <button
                            key={df.id}
                            type="button"
                            onClick={() => openDueModal(df.flat)}
                            className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                          >
                            <span>{df.label}:</span>
                            <span className="font-mono font-black">{formatMoney(df.amount)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {dashboardStats.alertFlats.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1 text-amber-800 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>নোটিশ:</span>
                      {dashboardStats.alertFlats.map((af) => (
                        <button
                          key={af.id}
                          type="button"
                          onClick={() => openDueModal(af.flat)}
                          className="px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-black cursor-pointer"
                        >
                          {af.label} ({formatMoney(af.amount)})
                        </button>
                      ))}
                    </div>
                  ) : dashboardStats.dueFlats.length === 0 ? (
                    <span className="text-emerald-700 flex items-center gap-1 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>কোনো ফ্ল্যাটে বকেয়া নেই (সকল পরিশোধিত)</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Quick Controllers: Lift Fee & Extra / Hidden Charge */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Controller 1: Lift Fee Manager */}
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-amber-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-amber-100">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-amber-100 rounded-xl text-amber-900">
                      <Sliders className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base text-slate-900">লিফট ফি নিয়ন্ত্রণ (Lift Fee)</h3>
                      <p className="text-xs text-slate-500">সব ইউনিটে অথবা বাছাইকৃত ইউনিটে প্রয়োগ করুন</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-amber-100 text-amber-900 font-bold text-[11px] rounded-lg">
                    সচল সুবিধা
                  </span>
                </div>

                <form onSubmit={handleApplyLiftFee} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">প্রয়োগের পরিধি</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBulkLiftMode('ALL')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          bulkLiftMode === 'ALL'
                            ? 'bg-amber-500 text-slate-950 border-amber-600 font-black shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        সকল ইউনিটে ({toBanglaDigits(rentableFlats.length)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkLiftMode('SELECTED')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          bulkLiftMode === 'SELECTED'
                            ? 'bg-amber-500 text-slate-950 border-amber-600 font-black shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        বাছাইকৃত ({toBanglaDigits(selectedLiftFlatIds.length)})
                      </button>
                    </div>
                  </div>

                  {bulkLiftMode === 'SELECTED' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold text-slate-700">ইউনিট নির্বাচন করুন:</label>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedLiftFlatIds.length === rentableFlats.length) {
                              setSelectedLiftFlatIds([]);
                            } else {
                              setSelectedLiftFlatIds(rentableFlats.map((f) => f.id));
                            }
                          }}
                          className="text-[10px] text-blue-900 font-bold hover:underline cursor-pointer"
                        >
                          {selectedLiftFlatIds.length === rentableFlats.length ? 'সব বাদ দিন' : 'সবগুলো নির্বাচন'}
                        </button>
                      </div>
                      <div className="max-h-36 overflow-y-auto p-2.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-4 sm:grid-cols-5 gap-1.5 text-xs">
                        {rentableFlats.map((flat) => {
                          const isChecked = selectedLiftFlatIds.includes(flat.id);
                          return (
                            <label
                              key={flat.id}
                              className={`flex items-center justify-center gap-1 p-1.5 rounded-lg border font-bold text-xs cursor-pointer transition ${
                                isChecked
                                  ? 'bg-amber-100 border-amber-400 text-amber-950'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedLiftFlatIds([...selectedLiftFlatIds, flat.id]);
                                  } else {
                                    setSelectedLiftFlatIds(selectedLiftFlatIds.filter((id) => id !== flat.id));
                                  }
                                }}
                                className="w-3.5 h-3.5 rounded text-amber-600"
                              />
                              <span>{formatUnitShort(flat, 'bn')}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">অ্যাকশন</label>
                      <select
                        value={bulkLiftAction}
                        onChange={(e: any) => setBulkLiftAction(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                      >
                        <option value="SET">নির্দিষ্ট ফি নির্ধারণ (Set)</option>
                        <option value="ADD">পূর্বেরটির সাথে যোগ (Add)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">লিফট ফি (৳)</label>
                      <input
                        type="number"
                        min="0"
                        step="50"
                        required
                        placeholder="0"
                        value={bulkLiftFee}
                        onChange={(e) => setBulkLiftFee(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>
                      {bulkLiftMode === 'ALL'
                        ? `সকল ${toBanglaDigits(rentableFlats.length)}টি ইউনিটে লিফট ফি প্রয়োগ করুন`
                        : `নির্বাচিত ${toBanglaDigits(selectedLiftFlatIds.length)} টি ইউনিটে লিফট ফি প্রয়োগ করুন`}
                    </span>
                  </button>
                </form>
              </div>

              {/* Controller 2: Extra / Hidden Charge Manager */}
              <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-blue-200 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-blue-100">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-blue-100 rounded-xl text-blue-900">
                      <DollarSign className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base text-slate-900">অতিরিক্ত / হিডেন চার্জ প্রয়োগ</h3>
                      <p className="text-xs text-slate-500">সার্ভিস, জেনারেটর বা মেরামত চার্জ যুক্ত করুন</p>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 bg-blue-100 text-blue-900 font-bold text-[11px] rounded-lg">
                    ঐচ্ছিক চার্জ
                  </span>
                </div>

                <form onSubmit={handleApplyExtraCharge} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">প্রয়োগের পরিধি</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setExtraChargeMode('ALL')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          extraChargeMode === 'ALL'
                            ? 'bg-blue-900 text-white border-blue-950 font-black shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        সকল ইউনিটে ({toBanglaDigits(rentableFlats.length)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setExtraChargeMode('SELECTED')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          extraChargeMode === 'SELECTED'
                            ? 'bg-blue-900 text-white border-blue-950 font-black shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        বাছাইকৃত ({toBanglaDigits(selectedExtraFlatIds.length)})
                      </button>
                    </div>
                  </div>

                  {extraChargeMode === 'SELECTED' && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold text-slate-700">ইউনিট নির্বাচন করুন:</label>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedExtraFlatIds.length === rentableFlats.length) {
                              setSelectedExtraFlatIds([]);
                            } else {
                              setSelectedExtraFlatIds(rentableFlats.map((f) => f.id));
                            }
                          }}
                          className="text-[10px] text-blue-900 font-bold hover:underline cursor-pointer"
                        >
                          {selectedExtraFlatIds.length === rentableFlats.length ? 'সব বাদ দিন' : 'সবগুলো নির্বাচন'}
                        </button>
                      </div>
                      <div className="max-h-36 overflow-y-auto p-2.5 bg-slate-50 rounded-xl border border-slate-200 grid grid-cols-4 sm:grid-cols-5 gap-1.5 text-xs">
                        {rentableFlats.map((flat) => {
                          const isChecked = selectedExtraFlatIds.includes(flat.id);
                          return (
                            <label
                              key={flat.id}
                              className={`flex items-center justify-center gap-1 p-1.5 rounded-lg border font-bold text-xs cursor-pointer transition ${
                                isChecked
                                  ? 'bg-blue-100 border-blue-400 text-blue-950'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedExtraFlatIds([...selectedExtraFlatIds, flat.id]);
                                  } else {
                                    setSelectedExtraFlatIds(selectedExtraFlatIds.filter((id) => id !== flat.id));
                                  }
                                }}
                                className="w-3.5 h-3.5 rounded text-blue-900"
                              />
                              <span>{formatUnitShort(flat, 'bn')}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">চার্জের খাত / বিবরণ</label>
                      <input
                        type="text"
                        required
                        value={extraChargeLabel}
                        onChange={(e) => setExtraChargeLabel(e.target.value)}
                        placeholder="যেমন: পরিচ্ছন্নতা / জেনারেটর ফি"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">চার্জের পরিমাণ (৳)</label>
                      <input
                        type="number"
                        min="1"
                        step="50"
                        required
                        placeholder="0"
                        value={extraChargeAmount}
                        onChange={(e) => setExtraChargeAmount(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {extraChargeMode === 'ALL'
                        ? `সকল ${toBanglaDigits(rentableFlats.length)}টি ইউনিটে অতিরিক্ত চার্জ যোগ করুন`
                        : `নির্বাচিত ${toBanglaDigits(selectedExtraFlatIds.length)} টি ইউনিটে অতিরিক্ত চার্জ যোগ করুন`}
                    </span>
                  </button>
                </form>
              </div>
            </div>

            {/* Overdue > 2 Months Section (Replaces Full Flat List on Dashboard) */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-rose-200 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-rose-200/80 space-y-3.5 bg-gradient-to-r from-rose-50/80 via-amber-50/40 to-white">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 border border-rose-300 text-rose-700 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-black text-base sm:text-lg text-slate-900">
                          ২ মাসের বেশি সময় বকেয়া রয়েছে (Overdue &gt; 2 Months)
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-rose-700 text-white font-black text-xs">
                          {toBanglaDigits(overdueMoreThanTwoMonths.length)} টি ইউনিট
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        ডিসেম্বর ২০২৬ থেকে হালনাগাদ হিসাব অনুযায়ী ২ মাসের বেশি সময় বকেয়া বা অপরিশোধিত থাকা ইউনিটসমূহ
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => openBillReportModal()}
                    className="w-full sm:w-auto px-4 py-2.5 min-h-[42px] bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl transition shadow-xs cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>ভাড়ার রশিদ তৈরি</span>
                  </button>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    {
                      id: 'ALL',
                      label: `সকল (> ২ মাস) — ${toBanglaDigits(overdueMoreThanTwoMonths.length)}`,
                    },
                    {
                      id: 'CONFIRMED_DUE',
                      label: `ঘোষিত বকেয়া — ${toBanglaDigits(
                        overdueMoreThanTwoMonths.filter((i) => i.kind === 'CONFIRMED_DUE').length
                      )}`,
                    },
                    {
                      id: 'LEDGER_GAP',
                      label: `হিসাব / পেমেন্ট বাকি — ${toBanglaDigits(
                        overdueMoreThanTwoMonths.filter((i) => i.kind === 'LEDGER_GAP').length
                      )}`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOverdueFilterMode(tab.id as any)}
                      className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                        overdueFilterMode === tab.id
                          ? 'bg-rose-700 text-white border-rose-800 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOverdueList.length === 0 ? (
                <div className="p-8 sm:p-10 text-center space-y-2 bg-white">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="font-black text-sm sm:text-base text-slate-900">
                    ২ মাসের বেশি সময় বকেয়া রয়েছে এমন কোনো ইউনিট নেই
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    সকল ভাড়াটিয়ার হিসাব হালনাগাদ রয়েছে। সকল ইউনিট ও ফ্ল্যাটের বিস্তারিত দেখতে উপরের &ldquo;২. বিল্ডিং ভিউ&rdquo; ট্যাবে যান।
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Card View (< md) */}
                  <div className="md:hidden divide-y divide-slate-200 bg-white">
                    {filteredOverdueList.map((item) => {
                      const { flat, tenant, dueAmount, unpaidMonthLabels, overdueMonthsCount, kind } = item;
                      const isShop = isShopUnit(flat);
                      return (
                        <div key={flat.id} className="p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-black text-base text-slate-900 inline-flex items-center gap-1">
                                  {isShop && <Store className="w-4 h-4 text-amber-600 shrink-0" />}
                                  <span>{formatUnitLabel(flat, 'bn')}</span>
                                </span>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                                  Level {flat.floor?.level}
                                </span>
                              </div>
                              {tenant ? (
                                <div className="flex items-center gap-2 mt-1 text-xs flex-wrap">
                                  <span className="font-bold text-slate-900">{tenant.fullNameBn}</span>
                                  <a
                                    href={`tel:${tenant.phone}`}
                                    className="font-mono text-blue-900 underline"
                                  >
                                    {tenant.phone}
                                  </a>
                                </div>
                              ) : (
                                <span className="inline-block mt-1 text-amber-800 font-bold bg-amber-50 px-2 py-0.5 rounded text-[11px] border border-amber-200">
                                  খালি (To Let) — পূর্ববর্তী বকেয়া
                                </span>
                              )}
                            </div>

                            <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-300 font-black text-xs shrink-0">
                              {toBanglaDigits(overdueMonthsCount)} মাস বকেয়া
                            </span>
                          </div>

                          <div className="p-2.5 rounded-xl bg-rose-50/50 border border-rose-200/80 text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-600 font-semibold">
                                {kind === 'CONFIRMED_DUE' ? 'মোট সংরক্ষিত বকেয়া:' : 'মাসিক নির্ধারিত ভাড়া:'}
                              </span>
                              <strong className="font-mono font-black text-rose-700 text-sm">
                                {kind === 'CONFIRMED_DUE'
                                  ? formatMoney(dueAmount)
                                  : formatMoney(item.monthlyRate)}
                              </strong>
                            </div>
                            {unpaidMonthLabels.length > 0 && (
                              <p className="text-[11px] text-slate-600">
                                অপরিশোধিত মাস:{' '}
                                <strong className="text-slate-900">
                                  {unpaidMonthLabels.slice(0, 4).join(', ')}
                                  {unpaidMonthLabels.length > 4
                                    ? ` (+ আরও ${toBanglaDigits(unpaidMonthLabels.length - 4)} মাস)`
                                    : ''}
                                </strong>
                              </p>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setRentDetailsFlat(flat)}
                              className="py-2.5 px-3 min-h-[40px] bg-indigo-50 hover:bg-indigo-100 text-indigo-950 border border-indigo-300 font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5 text-indigo-700" />
                              <span>ভাড়ার বিস্তারিত</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendOverdueReminder(item)}
                              className="py-2.5 px-3 min-h-[40px] bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                              <span>সতর্কতা পাঠান</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openDueModal(flat)}
                              className="py-2.5 px-3 min-h-[40px] bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Wallet className="w-3.5 h-3.5 text-amber-300" />
                              <span>বকেয়া সমন্বয়</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openBillReportModal(flat)}
                              className="py-2.5 px-3 min-h-[40px] bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-amber-300" />
                              <span>ভাড়ার রশিদ তৈরি</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs text-left min-w-[780px]">
                      <thead className="bg-rose-50/70 text-slate-800 font-bold border-b border-rose-200">
                        <tr>
                          <th className="py-3 px-4">ইউনিট ও তলা</th>
                          <th className="py-3 px-4">ভাড়াটিয়া ও মোবাইল</th>
                          <th className="py-3 px-4">বকেয়ার সময়কাল (&gt; ২ মাস)</th>
                          <th className="py-3 px-4">বকেয়া / মাসিক হার</th>
                          <th className="py-3 px-4 text-center">ব্যবস্থা ও রিমাইন্ডার</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {filteredOverdueList.map((item) => {
                          const { flat, tenant, dueAmount, unpaidMonthLabels, overdueMonthsCount, kind } = item;
                          const isShop = isShopUnit(flat);

                          return (
                            <tr key={flat.id} className="hover:bg-rose-50/30 transition">
                              <td className="py-3 px-4">
                                <span className="font-black text-sm text-slate-900 inline-flex items-center gap-1.5">
                                  {isShop && <Store className="w-4 h-4 text-amber-600 shrink-0" />}
                                  <span>{formatUnitLabel(flat, 'bn')}</span>
                                </span>
                                <span className="text-[11px] text-slate-500 block">
                                  Level {flat.floor?.level} • {flat.floor?.labelBn}
                                </span>
                              </td>

                              <td className="py-3 px-4">
                                {tenant ? (
                                  <div>
                                    <span className="font-bold text-slate-900 block">
                                      {tenant.fullNameBn}
                                    </span>
                                    <a
                                      href={`tel:${tenant.phone}`}
                                      className="text-[11px] text-blue-900 font-mono hover:underline"
                                    >
                                      {tenant.phone}
                                    </a>
                                    {tenant.moveInDate && (
                                      <span className="text-[10px] text-slate-400 block">
                                        ওঠার তারিখ:{' '}
                                        {new Date(tenant.moveInDate).toLocaleDateString('bn-BD')}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-amber-800 font-semibold bg-amber-50 px-2 py-0.5 rounded text-[11px] border border-amber-200">
                                    খালি (পূর্ববর্তী বকেয়া)
                                  </span>
                                )}
                              </td>

                              <td className="py-3 px-4 space-y-1">
                                <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-black text-[11px]">
                                  {toBanglaDigits(overdueMonthsCount)} মাস অপরিশোধিত
                                </span>
                                {unpaidMonthLabels.length > 0 && (
                                  <span className="block text-[11px] text-slate-600 max-w-xs">
                                    {unpaidMonthLabels.slice(0, 4).join(', ')}
                                    {unpaidMonthLabels.length > 4
                                      ? ` (+${toBanglaDigits(unpaidMonthLabels.length - 4)} মাস)`
                                      : ''}
                                  </span>
                                )}
                              </td>

                              <td className="py-3 px-4">
                                {kind === 'CONFIRMED_DUE' ? (
                                  <div>
                                    <span className="font-mono font-black text-sm text-rose-700 block">
                                      {formatMoney(dueAmount)}
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      মাসিক বিল: {formatMoney(item.monthlyRate)}
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-mono font-black text-sm text-amber-800 block">
                                      {formatMoney(item.monthlyRate)} / মাস
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      রেন্ট লেজারে পরিশোধ এন্ট্রি নেই
                                    </span>
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4">
                                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setRentDetailsFlat(flat)}
                                    className="px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 border border-indigo-300 font-bold text-xs rounded-xl inline-flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <History className="w-3.5 h-3.5 text-indigo-700" />
                                    <span>বিস্তারিত</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDueModal(flat)}
                                    className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <Wallet className="w-3.5 h-3.5 text-amber-300" />
                                    <span>বকেয়া</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openBillReportModal(flat)}
                                    className="px-2.5 py-1.5 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-amber-300" />
                                    <span>রশিদ</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSendOverdueReminder(item)}
                                    className="px-2.5 py-1.5 bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold text-xs rounded-xl inline-flex items-center gap-1 transition shadow-xs cursor-pointer"
                                    title="WhatsApp-এ বকেয়া সতর্কতা পাঠান"
                                  >
                                    <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                                    <span>সতর্কতা</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: বিল্ডিং ভিউ — Level 1 থেকে Level 8 (BUILDING VIEW)                */}
        {/* ========================================================================= */}
        {activeTab === 'building' && (
          <div className="space-y-6">
            <div className="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-black text-base sm:text-lg text-slate-900">
                    সাঈদী টাওয়ার — বিল্ডিং ভিউ (Level 1 থেকে Level 8)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Level 1 (নিচতলা দোকান ও ফ্ল্যাট) থেকে Level 8 (ছাদ) পর্যন্ত ভাড়া, লিফট, কারেন্ট বিল, পার্কিং চার্জ, ম্যানুয়াল বকেয়া, ভাড়ার বিস্তারিত ও ইনভয়েস ব্যবস্থাপনা
                  </p>
                </div>

                {/* Status color legends */}
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-500"></span>
                    <span>পরিশোধিত</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-red-500"></span>
                    <span>বকেয়া বিদ্যমান</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-slate-400"></span>
                    <span>খালি (To Let)</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-700"></span>
                    <span>মালিক</span>
                  </span>
                </div>
              </div>

              {/* Floor Jump Pills Level 1 - Level 8 */}
              <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-none -mx-1 px-1">
                {orderedFloors.map((floor) => (
                  <a
                    key={floor.id}
                    href={`#building-level-${floor.level}`}
                    className="px-3.5 py-2 min-h-[40px] inline-flex items-center rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-900 text-xs font-bold text-slate-800 whitespace-nowrap transition shrink-0"
                  >
                    Level {floor.level} • {floor.labelBn} ({toBanglaDigits(floor.flats?.length || 0)})
                  </a>
                ))}
              </div>
            </div>

            {/* Floor Stacks (Level 1 -> Level 8) */}
            <div className="space-y-4 sm:space-y-5">
              {orderedFloors.map((floor) => (
                <div
                  key={floor.id}
                  id={`building-level-${floor.level}`}
                  className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-xs scroll-mt-32"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-3 py-1 rounded-xl bg-blue-900 text-white font-black text-xs">
                        Level {floor.level}
                      </span>
                      <h4 className="font-black text-base text-slate-900">{floor.labelBn}</h4>
                      <span className="text-xs text-slate-400">({floor.labelEn})</span>
                    </div>

                    <div className="text-xs text-slate-500 font-semibold">
                      {toBanglaDigits(floor.flats?.length || 0)} টি ইউনিট
                    </div>
                  </div>

                  {/* Units grid or Rooftop notice */}
                  {(!floor.flats || floor.flats.length === 0) ? (
                    <div className="p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-600 font-semibold">
                      {floor.isRooftop
                        ? 'ছাদ (Rooftop Common Space) — ভবনের সকল বাসিন্দার জন্য কমন ছাদ সুবিধা; এখানে কোনো ভাড়াযোগ্য ইউনিট নেই।'
                        : 'এই তলায় কোনো ইউনিট নেই।'}
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {floor.flats?.map((flat: any) => {
                      const isOwner = flat.type === 'OWNER';
                      const isShop = isShopUnit(flat);
                      const activeTenant = getActiveTenantForFlat(flat);
                      const dueItem = duesData?.flats?.find((df: any) => df.flatId === flat.id);
                      const due = Number(flat.manualDue ?? dueItem?.totalDue ?? 0);
                      const pendingAlert = Number(flat.pendingDueAlert || 0);
                      const advanceGiven = Number(
                        activeTenant?.advanceAmount ??
                          flat.leases?.[0]?.securityDeposit ??
                          activeTenant?.leases?.[0]?.securityDeposit ??
                          0
                      );

                      return (
                        <div
                          key={flat.id}
                          className={`p-4 rounded-2xl border-2 transition flex flex-col justify-between ${
                            isOwner
                              ? 'bg-blue-50/60 border-blue-200'
                              : due > 0
                              ? 'bg-red-50/30 border-red-200'
                              : activeTenant
                              ? 'bg-emerald-50/30 border-emerald-200'
                              : 'bg-slate-50/70 border-slate-200'
                          }`}
                        >
                          <div>
                            {/* Header */}
                            <div className="flex items-center justify-between mb-2.5 gap-2">
                              <span className="font-black text-lg text-slate-900 flex items-center gap-1.5">
                                {isShop && <Store className="w-4 h-4 text-amber-600 shrink-0" />}
                                <span>{formatUnitLabel(flat, 'bn')}</span>
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                                  isOwner
                                    ? 'bg-blue-100 text-blue-900 border-blue-300'
                                    : activeTenant
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {isOwner ? 'মালিক' : activeTenant ? 'ভাড়া হয়েছে' : 'খালি (To Let)'}
                              </span>
                            </div>

                            {/* Tenant Details synced from Tenants & NID */}
                            {activeTenant && (
                              <div className="mb-2.5 p-2.5 bg-white rounded-xl border border-slate-200 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-black text-slate-900 truncate">
                                    {activeTenant.fullNameBn}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <a
                                      href={`tel:${activeTenant.phone}`}
                                      className="text-blue-900 hover:text-blue-700"
                                      title="কল করুন"
                                    >
                                      <Phone className="w-3.5 h-3.5" />
                                    </a>
                                    <a
                                      href={`https://api.whatsapp.com/send?phone=${normalizeWhatsAppPhone(
                                        activeTenant.phone
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-600 hover:text-emerald-700"
                                      title="WhatsApp"
                                    >
                                      <WhatsAppIcon className="w-3.5 h-3.5" />
                                    </a>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-mono">{activeTenant.phone}</span>
                                  <span>
                                    ওঠার তারিখ:{' '}
                                    <strong className="text-slate-700">
                                      {activeTenant.moveInDate
                                        ? new Date(activeTenant.moveInDate).toLocaleDateString('bn-BD')
                                        : '—'}
                                    </strong>
                                  </span>
                                </div>
                                {advanceGiven > 0 && (
                                  <div className="text-[11px] text-emerald-800 font-bold">
                                    অগ্রিম জামানত: {formatMoney(advanceGiven)}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Financial Breakdown Box (Rent, Lift, Current Bill, Parking Charge, Previous Due) */}
                            <div className="space-y-1.5 text-xs text-slate-700 bg-white/90 p-3 rounded-xl border border-slate-200">
                              <div className="flex justify-between items-center">
                                <span>মূল ভাড়া:</span>
                                <strong className="text-slate-950 font-mono font-black">
                                  {isOwner ? '—' : formatMoney(flat.baseRent || 0)}
                                </strong>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>লিফট ফি:</span>
                                <span className="font-mono font-bold text-amber-800">
                                  {isOwner ? '—' : formatMoney(flat.liftFee || 0)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="flex items-center gap-1">
                                  <Zap className="w-3 h-3 text-cyan-700" />
                                  <span>কারেন্ট বিল:</span>
                                </span>
                                <span className="font-mono font-bold text-cyan-900">
                                  {isOwner ? '—' : formatMoney(flat.currentBill || 0)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="flex items-center gap-1">
                                  <Car className="w-3 h-3 text-indigo-700" />
                                  <span>পার্কিং চার্জ:</span>
                                </span>
                                <span className="font-mono font-bold text-indigo-900">
                                  {isOwner ? '—' : formatMoney(flat.parkingCharge || 0)}
                                </span>
                              </div>
                              <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                                <span className="font-bold text-slate-800">মোট মাসিক বিল:</span>
                                <strong className="font-mono font-black text-blue-950">
                                  {isOwner
                                    ? '—'
                                    : formatMoney(
                                        Number(flat.baseRent || 0) +
                                          Number(flat.liftFee || 0) +
                                          Number(flat.currentBill || 0) +
                                          Number(flat.parkingCharge || 0)
                                      )}
                                </strong>
                              </div>
                              <div className="flex justify-between items-center pt-1.5 border-t border-slate-200">
                                <span className="font-bold">পূর্বের বকেয়া:</span>
                                <span
                                  className={`font-mono font-black ${
                                    due > 0 ? 'text-red-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {isOwner ? '—' : formatMoney(due)}
                                </span>
                              </div>
                            </div>

                            {/* System Alert for Partial Payment Remaining in বকেয়া */}
                            {!isOwner && pendingAlert > 0 && (
                              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px] text-amber-950 space-y-1">
                                <div className="flex items-center gap-1.5 font-black text-amber-900">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>অবশিষ্ট {formatMoney(pendingAlert)} বকেয়া নোটিশ</span>
                                </div>
                                <p className="text-[10px] leading-snug text-amber-900">
                                  {flat.pendingDueNote ||
                                    `আংশিক পরিশোধের অবশিষ্ট ${formatMoney(pendingAlert)} বকেয়াতে রয়েছে।`}
                                </p>
                              </div>
                            )}
                          </div>

                          {!isOwner && (
                            <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-2">
                              {/* Row 1: Charges Edit & Rent Details */}
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  onClick={() => openChargeEditModal(flat)}
                                  className="py-2 px-2 min-h-[40px] bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-950 font-bold text-[11px] rounded-lg transition cursor-pointer flex items-center justify-center gap-1"
                                  title="ভাড়া, লিফট, কারেন্ট ও পার্কিং চার্জ পরিবর্তন"
                                >
                                  <Edit className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                  <span>ভাড়া ও চার্জ এডিট</span>
                                </button>

                                <button
                                  onClick={() => setRentDetailsFlat(flat)}
                                  className="py-2 px-2 min-h-[40px] bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-950 font-bold text-[11px] rounded-lg transition cursor-pointer flex items-center justify-center gap-1"
                                  title="ওঠার তারিখ থেকে সমস্ত ভাড়ার বিবরণ"
                                >
                                  <History className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                                  <span>ভাড়ার বিস্তারিত</span>
                                </button>
                              </div>

                              {/* Row 2: Manual বকেয়া Management */}
                              <button
                                onClick={() => openDueModal(flat)}
                                className="w-full py-2 px-2 min-h-[40px] bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5"
                              >
                                <Wallet className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                <span>বকেয়া যোগ / পরিশোধ / সমন্বয়</span>
                              </button>

                              {/* Row 3: Create Invoice & Direct Send to Mobile */}
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  onClick={() => openBillReportModal(flat)}
                                  className="py-2.5 px-2 min-h-[42px] bg-blue-900 hover:bg-blue-800 text-white font-black text-[11px] rounded-xl transition cursor-pointer flex items-center justify-center gap-1 shadow-xs"
                                >
                                  <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  <span>ভাড়ার রশিদ তৈরি</span>
                                </button>
                                <button
                                  onClick={() => handleQuickSendFlatInvoice(flat)}
                                  className="py-2.5 px-2 min-h-[42px] bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] rounded-xl transition cursor-pointer flex items-center justify-center gap-1 shadow-xs"
                                  title={
                                    activeTenant?.phone
                                      ? `মোবাইল ${activeTenant.phone} এ পাঠান`
                                      : 'ভাড়ার রশিদ পাঠান'
                                  }
                                >
                                  <Send className="w-3.5 h-3.5 shrink-0" />
                                  <span>মোবাইলে পাঠান</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: ভাড়াটিয়া তালিকা ও নথি — Level 1 থেকে Level 8 (TENANTS & NID)    */}
        {/* ========================================================================= */}
        {activeTab === 'tenants' && (
          <div className="space-y-5 sm:space-y-6">
            <div className="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-black text-base sm:text-lg text-slate-900">
                    ভাড়াটিয়া তালিকা ও জাতীয় পরিচয়পত্র (NID) নথি — Level 1 থেকে Level 8
                  </h3>
                  <p className="text-xs text-slate-500">
                    তথ্য, অগ্রিম জামানত, ওঠার তারিখ ও সংযুক্ত নথি (JPG/PNG/PDF/যেকোনো ফরম্যাট) নিরাপদে সংরক্ষিত থাকে এবং শুধুমাত্র অ্যাডমিন দেখতে ও অপসারণ করতে পারবেন।
                  </p>
                </div>

                <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-950 font-medium max-w-md">
                  <span className="font-bold block text-emerald-900 mb-0.5 flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>নিরাপদ তথ্য ও নথি সুরক্ষা:</span>
                  </span>
                  অ্যাডমিন নিজে না মোছা পর্যন্ত কোনো ভাড়াটিয়ার তথ্য, অগ্রিম, ওঠার তারিখ বা আপলোডকৃত ডকুমেন্ট মুছে যাবে না।
                </div>
              </div>

              {/* Search, Filter & Floor Jump Pills Level 1 - Level 8 */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 pt-1">
                <div className="relative flex-1 sm:min-w-[200px] sm:max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tenantSearch}
                    onChange={(e) => setTenantSearch(e.target.value)}
                    placeholder="ভাড়াটিয়ার নাম, মোবাইল, NID বা ইউনিট খুঁজুন..."
                    className="w-full pl-9 pr-3 py-2 min-h-[42px] bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: 'ALL', label: 'সব ইউনিট' },
                    { id: 'OCCUPIED', label: 'বর্তমান ভাড়াটিয়া' },
                    { id: 'VACANT', label: 'খালি (To Let)' },
                    { id: 'DOCS', label: 'নথি যুক্ত আছে' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTenantStatusFilter(f.id as any)}
                      className={`px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold border transition cursor-pointer ${
                        tenantStatusFilter === f.id
                          ? 'bg-blue-900 text-white border-blue-950'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-none -mx-1 px-1">
                {orderedFloors.map((floor) => (
                  <a
                    key={floor.id}
                    href={`#tenants-level-${floor.level}`}
                    className="px-3.5 py-2 min-h-[40px] inline-flex items-center rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-900 text-xs font-bold text-slate-800 whitespace-nowrap transition shrink-0"
                  >
                    Level {floor.level} • {floor.labelBn}
                  </a>
                ))}
              </div>
            </div>

            {/* Floor wise tenant & document cards (Level 1 -> Level 7) */}
            <div className="space-y-6">
              {orderedFloors.map((floor) => {
                const rawFloorFlats = floor.flats || [];
                const floorFlats = rawFloorFlats.filter((flat: any) => {
                  const activeLease = flat.leases?.find(
                    (l: any) => l.status === 'ACTIVE' && l.tenant?.isActive
                  );
                  const tenant =
                    activeLease?.tenant ||
                    tenants.find((t: any) => t.flatId === flat.id && t.isActive) ||
                    null;
                  const hasActiveTenant = Boolean(tenant && tenant.isActive);
                  const flatDocs = flat.documents || tenant?.documents || [];

                  if (tenantStatusFilter === 'OCCUPIED' && !hasActiveTenant) return false;
                  if (tenantStatusFilter === 'VACANT' && (hasActiveTenant || flat.type === 'OWNER')) return false;
                  if (tenantStatusFilter === 'DOCS' && flatDocs.length === 0) return false;

                  if (tenantSearch.trim()) {
                    const q = tenantSearch.trim().toLowerCase();
                    const unitLabel = formatUnitLabel(flat, 'bn').toLowerCase();
                    const code = (flat.code || '').toLowerCase();
                    const nameBn = (tenant?.fullNameBn || '').toLowerCase();
                    const nameEn = (tenant?.fullNameEn || '').toLowerCase();
                    const phone = (tenant?.phone || '').toLowerCase();
                    const nid = (tenant?.nationalId || '').toLowerCase();
                    if (
                      !unitLabel.includes(q) &&
                      !code.includes(q) &&
                      !nameBn.includes(q) &&
                      !nameEn.includes(q) &&
                      !phone.includes(q) &&
                      !nid.includes(q)
                    ) {
                      return false;
                    }
                  }
                  return true;
                });

                if ((tenantSearch.trim() || tenantStatusFilter !== 'ALL') && floorFlats.length === 0) {
                  return null;
                }

                return (
                  <div
                    key={floor.id}
                    id={`tenants-level-${floor.level}`}
                    className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-xs scroll-mt-32"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-xl bg-blue-900 text-white font-black text-xs">
                          Level {floor.level}
                        </span>
                        <h4 className="font-black text-base text-slate-900">{floor.labelBn}</h4>
                        <span className="text-xs text-slate-400">({floor.labelEn})</span>
                      </div>
                      <span className="text-xs font-semibold text-slate-500">
                        {toBanglaDigits(floorFlats.length)} টি ইউনিট
                      </span>
                    </div>

                    {floorFlats.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-600 font-semibold">
                        {floor.isRooftop
                          ? 'ছাদ (Rooftop Common Space) — ভবনের কমন স্পেস; এখানে কোনো ভাড়াটিয়া ইউনিট নেই।'
                          : 'এই তলায় কোনো ইউনিট নেই।'}
                      </div>
                    ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {floorFlats.map((flat: any) => {
                        const isOwner = flat.type === 'OWNER';
                        const isShop = isShopUnit(flat);
                        const activeLease = flat.leases?.find(
                          (l: any) => l.status === 'ACTIVE' && l.tenant?.isActive
                        );
                        const tenant =
                          activeLease?.tenant ||
                          tenants.find((t: any) => t.flatId === flat.id && t.isActive) ||
                          null;
                        const hasActiveTenant = Boolean(tenant && tenant.isActive);
                        const unitLabel = formatUnitLabel(flat, 'bn');
                        const advanceVal =
                          tenant?.advanceAmount ??
                          activeLease?.securityDeposit ??
                          tenant?.leases?.[0]?.securityDeposit ??
                          0;

                        // Documents linked to this flat or tenant
                        const flatDocs: AdminDocItem[] =
                          flat.documents || tenant?.documents || [];

                        return (
                          <div
                            key={flat.id}
                            className="bg-slate-50/70 rounded-2xl p-5 border border-slate-200 flex flex-col justify-between hover:border-blue-900 transition"
                          >
                            <div>
                              <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-3">
                                <span className="px-3 py-1 rounded-xl bg-blue-900 text-white font-black text-sm inline-flex items-center gap-1.5">
                                  {isShop && <Store className="w-3.5 h-3.5 text-amber-300" />}
                                  <span>{unitLabel}</span>
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                                    isOwner
                                      ? 'bg-blue-100 text-blue-900 border-blue-300'
                                      : hasActiveTenant
                                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                      : 'bg-amber-50 text-amber-900 border-amber-300'
                                  }`}
                                >
                                  {isOwner
                                    ? 'মালিক'
                                    : hasActiveTenant
                                    ? 'উঠা (বর্তমান)'
                                    : 'নামা (খালি)'}
                                </span>
                              </div>

                              {isOwner ? (
                                <div className="py-4 text-center text-xs text-blue-950 font-bold">
                                  মালিকের নিজস্ব ফ্ল্যাট (E2-E3 ডুপ্লেক্স ইউনিট)
                                </div>
                              ) : hasActiveTenant ? (
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <h5 className="font-black text-slate-900 text-base">
                                      {tenant.fullNameBn}
                                    </h5>
                                    <span className="text-[11px] text-slate-500 block font-sans">
                                      {tenant.fullNameEn}
                                    </span>
                                  </div>

                                  <div className="pt-2 border-t border-slate-200 space-y-1.5 text-slate-600">
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-500">মোবাইল নম্বর:</span>
                                      <div className="flex items-center gap-1.5">
                                        <a
                                          href={`tel:${tenant.phone}`}
                                          className="font-bold text-slate-900 hover:underline font-mono"
                                        >
                                          {tenant.phone}
                                        </a>
                                        <a
                                          href={`https://api.whatsapp.com/send?phone=${normalizeWhatsAppPhone(
                                            tenant.phone
                                          )}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-emerald-600 hover:text-emerald-700"
                                          title="WhatsApp"
                                        >
                                          <WhatsAppIcon className="w-3.5 h-3.5" />
                                        </a>
                                      </div>
                                    </div>

                                    {tenant.altPhone && (
                                      <div className="flex justify-between">
                                        <span className="text-slate-500">বিকল্প মোবাইল:</span>
                                        <strong className="text-slate-800 font-mono">{tenant.altPhone}</strong>
                                      </div>
                                    )}

                                    {/* NID Field */}
                                    <div className="p-2 bg-white rounded-xl border border-slate-200">
                                      <span className="text-[11px] font-bold text-slate-500 block mb-0.5 flex items-center gap-1">
                                        <FileBadge className="w-3.5 h-3.5 text-blue-900" />
                                        <span>জাতীয় পরিচয়পত্র / NID নম্বর:</span>
                                      </span>
                                      <span className="font-mono font-bold text-slate-900 text-xs">
                                        {tenant.nationalId || 'নম্বর যুক্ত করা হয়নি (এডিটে যুক্ত করুন)'}
                                      </span>
                                    </div>

                                    <div className="flex justify-between">
                                      <span className="text-slate-500">পেশা:</span>
                                      <strong className="text-slate-900">{tenant.occupation || '—'}</strong>
                                    </div>

                                    <div className="flex justify-between">
                                      <span className="text-slate-500">পরিবারের সদস্য:</span>
                                      <strong className="text-slate-900">
                                        {toBanglaDigits(tenant.familyMembersCount || 1)} জন
                                      </strong>
                                    </div>

                                    <div className="flex justify-between">
                                      <span className="text-slate-500">ওঠার তারিখ (Move In):</span>
                                      <strong className="text-slate-900">
                                        {tenant.moveInDate
                                          ? new Date(tenant.moveInDate).toLocaleDateString('bn-BD')
                                          : '—'}
                                      </strong>
                                    </div>

                                    <div className="flex justify-between">
                                      <span className="text-slate-500">অগ্রিম জামানত (Advance):</span>
                                      <strong className="text-emerald-700 font-mono font-black">
                                        {advanceVal > 0 ? formatMoney(advanceVal) : '৳০'}
                                      </strong>
                                    </div>

                                    {tenant.permanentAddress && (
                                      <div>
                                        <span className="text-slate-500 block text-[11px]">স্থায়ী ঠিকানা:</span>
                                        <span className="text-slate-900 font-medium text-[11px]">
                                          {tenant.permanentAddress}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <h5 className="font-bold text-slate-400 text-base italic">
                                      কোনো ভাড়াটিয়া নেই (খালি)
                                    </h5>
                                    <span className="text-[11px] text-slate-400 block font-sans">
                                      No Active Tenant • Ready for New Tenant
                                    </span>
                                  </div>

                                  <div className="pt-2 border-t border-slate-200 space-y-1 text-slate-400">
                                    <div className="flex justify-between">
                                      <span>মোবাইল নম্বর:</span>
                                      <span className="font-mono font-bold">—</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>ওঠার তারিখ (Move In):</span>
                                      <span>—</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>অগ্রিম জামানত (Advance):</span>
                                      <span>—</span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Admin-Only Documents Section (Available for EVERY unit!) */}
                              {!isOwner && (
                                <div className="mt-3 p-3 bg-white rounded-xl border border-slate-200 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-black text-blue-950 flex items-center gap-1">
                                      <Lock className="w-3 h-3 text-blue-900" />
                                      <span>সংযুক্ত নথিপত্র (Admin Only)</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openDocUploadModal(flat, tenant)}
                                      className="px-2.5 py-1.5 min-h-[34px] rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                                    >
                                      <Upload className="w-3.5 h-3.5 text-amber-300" />
                                      <span>আপলোড</span>
                                    </button>
                                  </div>

                                  {flatDocs.length === 0 ? (
                                    <p className="text-[10px] text-slate-400 italic">
                                      এখনো কোনো নথি আপলোড করা হয়নি (JPG, PNG, PDF বা যেকোনো ফরম্যাট)।
                                    </p>
                                  ) : (
                                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                      {flatDocs.map((doc) => (
                                        <div
                                          key={doc.id}
                                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px]"
                                        >
                                          <div className="min-w-0">
                                            <span className="font-bold text-slate-900 block truncate">
                                              {doc.fileName}
                                            </span>
                                            <span className="text-[10px] text-slate-500 block">
                                              {DOC_TYPE_LABELS[doc.type] || doc.type}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => setViewingDoc({ doc, unitLabel })}
                                              className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-900 cursor-pointer"
                                              title="নথি দেখুন (শুধুমাত্র অ্যাডমিন)"
                                            >
                                              <Eye className="w-4 h-4" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDeleteDocument(doc, unitLabel)}
                                              className="p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer"
                                              title="নথি মুছুন"
                                            >
                                              <Trash2 className="w-4 h-4" />
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {!isOwner && (
                              <div className="mt-4 pt-3 border-t border-slate-200 space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    onClick={() => openTenantEditModal(flat)}
                                    className="py-2.5 px-2 min-h-[42px] bg-white hover:bg-slate-100 border border-slate-300 rounded-xl text-slate-900 font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1"
                                  >
                                    <Edit className="w-3.5 h-3.5 text-blue-900 shrink-0" />
                                    <span>তথ্য ও NID এডিট</span>
                                  </button>

                                  {hasActiveTenant ? (
                                    <button
                                      type="button"
                                      onClick={() => requestOccupancyChange(tenant, false, flat)}
                                      className="py-2.5 px-2 min-h-[42px] rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1 border bg-amber-50 hover:bg-amber-100 text-amber-950 border-amber-300"
                                    >
                                      <UserX className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                      <span>নামা (Vacate)</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openTenantEditModal(flat)}
                                      className="py-2.5 px-2 min-h-[42px] rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1 border bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border-emerald-300"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                      <span>+ নতুন ভাড়াটিয়া</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL 1: UNIFIED UNIT CHARGES MODAL (Rent, Lift, Current Bill, Parking)   */}
      {/* ========================================================================= */}
      {chargeEditModalOpen && targetChargeFlat && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200 sm:my-auto max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overscroll-contain safe-pb">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 mb-5">
              <div className="flex items-center gap-2 min-w-0">
                <Edit className="w-5 h-5 text-emerald-700 shrink-0" />
                <h3 className="font-black text-base sm:text-lg text-slate-900 truncate">
                  ভাড়া ও চার্জ নির্ধারণ — {formatUnitLabel(targetChargeFlat, 'bn')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChargeEditModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>

            <form onSubmit={handleSaveUnitCharges} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  মূল ভাড়া (Base Rent - ৳)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={chargeEditForm.baseRent}
                  onChange={(e) =>
                    setChargeEditForm({ ...chargeEditForm, baseRent: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-black text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  লিফট ফি (Lift Fee - ৳)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={chargeEditForm.liftFee}
                  onChange={(e) =>
                    setChargeEditForm({ ...chargeEditForm, liftFee: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-bold text-amber-800 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-none font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-cyan-900 mb-1 flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5" />
                    <span>কারেন্ট বিল (৳)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={chargeEditForm.currentBill}
                    onChange={(e) =>
                      setChargeEditForm({ ...chargeEditForm, currentBill: e.target.value })
                    }
                    className="w-full px-3 py-2.5 bg-cyan-50/50 border border-cyan-300 rounded-xl text-sm font-black text-cyan-950 focus:bg-white focus:ring-2 focus:ring-cyan-600 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-indigo-900 mb-1 flex items-center gap-1">
                    <Car className="w-3.5 h-3.5" />
                    <span>পার্কিং চার্জ (৳)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={chargeEditForm.parkingCharge}
                    onChange={(e) =>
                      setChargeEditForm({
                        ...chargeEditForm,
                        parkingCharge: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2.5 bg-indigo-50/50 border border-indigo-300 rounded-xl text-sm font-black text-indigo-950 focus:bg-white focus:ring-2 focus:ring-indigo-600 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-900 text-white rounded-xl text-xs flex justify-between items-center">
                <span>মোট মাসিক নির্ধারিত চার্জ:</span>
                <strong className="font-mono text-base text-amber-300">
                  {formatMoney(
                    Number(chargeEditForm.baseRent || 0) +
                      Number(chargeEditForm.liftFee || 0) +
                      Number(chargeEditForm.currentBill || 0) +
                      Number(chargeEditForm.parkingCharge || 0)
                  )}
                </strong>
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setChargeEditModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs transition shadow cursor-pointer min-h-[44px]"
                >
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: MANUAL বকেয়া & DUE CLEARANCE MODAL                              */}
      {/* ========================================================================= */}
      {dueModalOpen && targetDueFlat && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200 sm:my-auto max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overscroll-contain safe-pb">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 mb-5">
              <div className="flex items-center gap-2 min-w-0">
                <Wallet className="w-5 h-5 text-blue-900 shrink-0" />
                <h3 className="font-black text-base sm:text-lg text-slate-900 truncate">
                  বকেয়া ব্যবস্থাপনা — {formatUnitLabel(targetDueFlat, 'bn')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDueModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>

            {Number(targetDueFlat.pendingDueAlert || 0) > 0 && (
              <div className="mb-4 p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs space-y-2">
                <p className="font-black text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>সিস্টেম নোটিশ: অবশিষ্ট {formatMoney(targetDueFlat.pendingDueAlert)}</span>
                </p>
                <p className="text-amber-900 text-[11px]">{targetDueFlat.pendingDueNote}</p>
                <button
                  type="button"
                  onClick={() => handleDismissDueAlert(targetDueFlat)}
                  className="text-[11px] font-bold text-blue-900 hover:underline cursor-pointer"
                >
                  শুধু নোটিশটি বন্ধ করুন (Dismiss)
                </button>
              </div>
            )}

            <div className="mb-4 p-3 rounded-xl bg-slate-100 flex justify-between items-center text-xs">
              <span className="font-bold text-slate-600">বর্তমান সংরক্ষিত বকেয়া:</span>
              <strong className="font-mono font-black text-base text-red-700">
                {formatMoney(Number(targetDueFlat.manualDue || 0))}
              </strong>
            </div>

            <form onSubmit={handleDueSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">অ্যাকশন নির্বাচন করুন</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDueAction('ADD')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      dueAction === 'ADD'
                        ? 'bg-red-700 text-white border-red-800 font-black'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    + বকেয়া যোগ করুন
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueAction('SET')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      dueAction === 'SET'
                        ? 'bg-amber-600 text-white border-amber-700 font-black'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    নির্দিষ্ট বকেয়া সেট
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueAction('PARTIAL')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      dueAction === 'PARTIAL'
                        ? 'bg-blue-900 text-white border-blue-950 font-black'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    আংশিক পরিশোধ
                  </button>
                  <button
                    type="button"
                    onClick={() => setDueAction('CLEAR_ALL')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      dueAction === 'CLEAR_ALL'
                        ? 'bg-emerald-600 text-white border-emerald-700 font-black'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    সম্পূর্ণ পরিশোধ
                  </button>
                </div>
              </div>

              {dueAction !== 'CLEAR_ALL' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {dueAction === 'ADD'
                      ? 'কত টাকা বকেয়া যোগ করবেন (৳)'
                      : dueAction === 'SET'
                      ? 'মোট বকেয়া নির্ধারণ করুন (৳)'
                      : 'পরিশোধের পরিমাণ (৳)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    required
                    value={dueAmountInput}
                    onChange={(e) => setDueAmountInput(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">নোট / বিবরণ (ঐচ্ছিক)</label>
                <input
                  type="text"
                  placeholder="যেমন: পূর্বের মাসের বাকি অথবা নগদ জমা"
                  value={dueNoteInput}
                  onChange={(e) => setDueNoteInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDueModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-blue-900 hover:bg-blue-800 text-white rounded-xl font-black text-xs transition shadow cursor-pointer min-h-[44px]"
                >
                  নিশ্চিত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: TENANT & NID DETAILS EDIT MODAL                                  */}
      {/* ========================================================================= */}
      {tenantEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto sm:my-auto overscroll-contain safe-pb">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-5">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-900 shrink-0" />
                <div>
                  <h3 className="font-black text-base sm:text-lg text-slate-900">
                    {tenantEditForm.tenantId
                      ? `ভাড়াটিয়া ও নথি এডিট — ${tenantEditForm.flatLabel || tenantEditForm.flatCode}`
                      : `নতুন ভাড়াটিয়ার তথ্য ইনপুট — ${tenantEditForm.flatLabel || tenantEditForm.flatCode}`}
                  </h3>
                  <p className="text-xs text-slate-500">
                    সংরক্ষিত সকল তথ্য, অগ্রিম ও ওঠার তারিখ অ্যাডমিন না মোছা পর্যন্ত স্থায়ী থাকবে।
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTenantEditModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>

            <form onSubmit={handleSaveTenantDetails} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ভাড়াটিয়ার নাম (বাংলা) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={tenantEditForm.fullNameBn}
                    onChange={(e) => setTenantEditForm({ ...tenantEditForm, fullNameBn: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">নাম (English)</label>
                  <input
                    type="text"
                    value={tenantEditForm.fullNameEn}
                    onChange={(e) => setTenantEditForm({ ...tenantEditForm, fullNameEn: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    মোবাইল নম্বর <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={tenantEditForm.phone}
                    onChange={(e) => setTenantEditForm({ ...tenantEditForm, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">বিকল্প মোবাইল (Alt Phone)</label>
                  <input
                    type="text"
                    value={tenantEditForm.altPhone}
                    onChange={(e) => setTenantEditForm({ ...tenantEditForm, altPhone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
              </div>

              {/* NID / Document Details Input */}
              <div className="p-3.5 bg-blue-50/50 rounded-2xl border border-blue-200">
                <label className="block text-xs font-black text-blue-950 mb-1.5 flex items-center gap-1.5">
                  <FileBadge className="w-4 h-4 text-blue-900" />
                  <span>জাতীয় পরিচয়পত্র / NID বিবরণ (Document Details):</span>
                </label>
                <input
                  type="text"
                  placeholder="যেমন: স্মার্ট কার্ড নং: 8273648192 অথবা NID তথ্য"
                  value={tenantEditForm.nationalId}
                  onChange={(e) => setTenantEditForm({ ...tenantEditForm, nationalId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-blue-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-blue-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">পেশা</label>
                  <input
                    type="text"
                    value={tenantEditForm.occupation}
                    onChange={(e) => setTenantEditForm({ ...tenantEditForm, occupation: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">পরিবারের সদস্য সংখ্যা</label>
                  <input
                    type="number"
                    min="1"
                    value={tenantEditForm.familyMembersCount}
                    onChange={(e) =>
                      setTenantEditForm({
                        ...tenantEditForm,
                        familyMembersCount: Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">স্থায়ী ঠিকানা</label>
                <input
                  type="text"
                  value={tenantEditForm.permanentAddress}
                  onChange={(e) =>
                    setTenantEditForm({ ...tenantEditForm, permanentAddress: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    অগ্রিম জামানত (Advance Given - ৳)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="যেমন: 20000"
                    value={tenantEditForm.advanceAmount}
                    onChange={(e) =>
                      setTenantEditForm({ ...tenantEditForm, advanceAmount: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ওঠার তারিখ (Move In Date)
                  </label>
                  <input
                    type="date"
                    value={tenantEditForm.moveInDate}
                    onChange={(e) =>
                      setTenantEditForm({ ...tenantEditForm, moveInDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold focus:bg-white focus:ring-2 focus:ring-blue-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTenantEditModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-blue-900 hover:bg-blue-800 text-white rounded-xl font-black text-xs transition shadow cursor-pointer min-h-[44px]"
                >
                  সংরক্ষণ করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: DOCUMENT UPLOAD MODAL (ANY FORMAT, ADMIN ONLY SAFE STORAGE)      */}
      {/* ========================================================================= */}
      {docUploadModalOpen && docUploadTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 max-w-md w-full shadow-2xl border border-slate-200 sm:my-auto max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overscroll-contain safe-pb">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-blue-900" />
                <div>
                  <h3 className="font-black text-base text-slate-900">
                    নথি আপলোড — {formatUnitLabel(docUploadTarget.flat, 'bn')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    JPG, PNG, PDF বা যেকোনো ফরম্যাট • শুধুমাত্র অ্যাডমিন দেখতে পারবেন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDocUploadModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>

            <form onSubmit={handleUploadDocumentSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">নথির ধরন</label>
                <select
                  value={docUploadType}
                  onChange={(e) => setDocUploadType(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                >
                  <option value="NID_FRONT">NID (সামনের অংশ)</option>
                  <option value="NID_BACK">NID (পিছনের অংশ)</option>
                  <option value="AGREEMENT">ভাড়ার চুক্তিপত্র (Agreement)</option>
                  <option value="POLICE_VERIFICATION">পুলিশ ভেরিফিকেশন</option>
                  <option value="PHOTO">ভাড়াটিয়ার ছবি</option>
                  <option value="OTHER">অন্যান্য ফাইল / ডকুমেন্ট</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ফাইল নির্বাচন করুন (JPG, PNG, PDF বা যেকোনো ফরম্যাট) <span className="text-red-600">*</span>
                </label>
                <input
                  type="file"
                  required
                  accept="*/*"
                  onChange={(e) => setDocUploadFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 bg-slate-50 border border-dashed border-blue-400 rounded-xl text-xs font-medium file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-blue-900 file:text-white file:font-bold cursor-pointer"
                />
                {docUploadFile && (
                  <p className="text-[11px] text-emerald-700 font-bold mt-1">
                    নির্বাচিত: {docUploadFile.name} ({(docUploadFile.size / 1024).toFixed(1)} KB)
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">নোট (ঐচ্ছিক)</label>
                <input
                  type="text"
                  placeholder="যেমন: মূল কপি যাচাইকৃত"
                  value={docUploadNote}
                  onChange={(e) => setDocUploadNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDocUploadModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isUploadingDoc || !docUploadFile}
                  className="flex-1 py-2.5 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-xl font-black cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-300" />
                  <span>{isUploadingDoc ? 'আপলোড হচ্ছে...' : 'নিরাপদে সংরক্ষণ করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: MANDATORY DOUBLE CONFIRMATION FOR "উঠা / নামা" (MOVE IN/OUT)      */}
      {/* ========================================================================= */}
      {occupancyConfirmModalOpen && targetTenantForOccupancy && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-8 max-w-md w-full shadow-2xl border-2 border-amber-400 sm:my-auto max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overscroll-contain safe-pb">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setOccupancyConfirmModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-amber-100 border border-amber-300 flex items-center justify-center mx-auto mb-4 text-amber-700">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div className="text-center space-y-2 mb-6">
              <span
                className={`px-3 py-1 rounded-full font-black text-xs uppercase tracking-wider ${
                  newOccupancyState ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                }`}
              >
                {newOccupancyState ? 'ভাড়াটিয়া উঠা নিশ্চিতকরণ' : 'ভাড়াটিয়া নামা ও তথ্য অপসারণ'}
              </span>
              <h3 className="text-lg font-black text-slate-900">
                {newOccupancyState
                  ? `আপনি কি ${formatUnitLabel(targetTenantForOccupancy.flat || { code: targetTenantForOccupancy.flatCode }, 'bn')} এর ভাড়াটিয়াকে 'উঠা (বর্তমান)' করতে চান?`
                  : `আপনি কি নিশ্চিতভাবে এই ভাড়াটিয়াকে 'নামা (খালি)' করতে চান?`}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                ইউনিট:{' '}
                <strong>
                  {formatUnitLabel(targetTenantForOccupancy.flat || { code: targetTenantForOccupancy.flatCode }, 'bn')}
                </strong>{' '}
                • বর্তমান ভাড়াটিয়া: <strong>{targetTenantForOccupancy.fullNameBn}</strong>
              </p>
            </div>

            <div
              className={`p-3.5 rounded-xl border text-xs font-medium mb-6 text-left ${
                newOccupancyState
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              {newOccupancyState ? (
                <p>এই পরিবর্তনের ফলে ইউনিটটির অবস্থা স্বয়ংক্রিয়ভাবে &apos;OCCUPIED&apos; হিসেবে হালনাগাদ হবে।</p>
              ) : (
                <p className="text-slate-700 leading-relaxed">
                  &apos;নামা&apos; নিশ্চিত করলে এই ইউনিটের পূর্বের ভাড়াটিয়ার সংরক্ষিত তথ্য, নথি ও অগ্রিম জামানত সম্পূর্ণভাবে মুছে ফেলা হবে এবং ইউনিটটি খালি (VACANT) হবে।
                </p>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setOccupancyConfirmModalOpen(false)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
              >
                না, ফিরে যান
              </button>
              <button
                type="button"
                onClick={executeOccupancyChange}
                className={`flex-1 py-3 rounded-xl font-black text-xs transition shadow cursor-pointer min-h-[44px] text-white ${
                  newOccupancyState ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {newOccupancyState ? 'হ্যাঁ, উঠা নিশ্চিত করুন' : 'হ্যাঁ, নামা ও তথ্য মুছুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: INVOICE & PROFESSIONAL MONEY RECEIPT GENERATOR                   */}
      {/* ========================================================================= */}
      {billReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-8 max-w-xl w-full shadow-2xl border border-slate-200 max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto sm:my-auto overscroll-contain safe-pb">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-5">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-900 shrink-0" />
                <div>
                  <h3 className="font-black text-base sm:text-lg text-slate-900">
                    ভাড়ার রশিদ তৈরি
                  </h3>
                  <p className="text-xs text-slate-500">
                    Tenants &amp; NID থেকে স্বয়ংক্রিয়ভাবে তথ্য যুক্ত হবে (অ্যাডমিন যেকোনো তথ্য পরিবর্তন করতে পারবেন)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBillReportModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>

            <form onSubmit={handleGenerateCustomBillAndReceipt} className="space-y-4">
              {/* Unit Selection */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ইউনিট নির্বাচন করুন (Select Unit)
                </label>
                <select
                  value={billForm.flatId}
                  onChange={(e) => handleBillFlatChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                >
                  {rentableFlats.map((flat: any) => (
                    <option key={flat.id} value={flat.id}>
                      {formatUnitLabel(flat, 'bn')} ({flat.floor?.labelBn}) — ভাড়া {formatMoney(flat.baseRent || 0)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tenant Name & Phone (Auto-filled from Tenants & NID, editable anytime) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ভাড়াটিয়ার নাম <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: মোহাম্মদ রফিক"
                    value={billForm.tenantName}
                    onChange={(e) => setBillForm({ ...billForm, tenantName: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    মোবাইল নম্বর (সরাসরি পাঠানোর জন্য)
                  </label>
                  <input
                    type="text"
                    placeholder="018XXXXXXXX"
                    value={billForm.tenantPhone}
                    onChange={(e) => setBillForm({ ...billForm, tenantPhone: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              </div>

              {/* Optional Date, Mandatory Month & Year */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <label className="block text-xs font-bold text-slate-800 mb-2">
                  ইনভয়েসের মাস, বছর ও তারিখ (তারিখ বাধ্যতামূলক নয়):
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">তারিখ (ঐচ্ছিক):</span>
                    <input
                      type="number"
                      min="1"
                      max="31"
                      placeholder="ঐচ্ছিক"
                      value={billForm.day}
                      onChange={(e) => setBillForm({ ...billForm, day: e.target.value })}
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-bold text-center focus:ring-2 focus:ring-blue-900 focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">ভাড়ার মাস:</span>
                    <select
                      value={billForm.monthName}
                      onChange={(e) => setBillForm({ ...billForm, monthName: e.target.value })}
                      className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold focus:ring-2 focus:ring-blue-900 focus:outline-none"
                    >
                      {BENGALI_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">বছর (Year):</span>
                    <input
                      type="number"
                      min="2020"
                      max="2035"
                      required
                      value={billForm.year}
                      onChange={(e) => setBillForm({ ...billForm, year: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg text-sm font-bold text-center focus:ring-2 focus:ring-blue-900 focus:outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Base Rent, Lift Fee, Current Bill, Parking Charge */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">মূল ভাড়া (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={billForm.baseRent}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setBillForm({
                        ...billForm,
                        baseRent: valStr,
                        paidAmount: String(
                          Number(valStr || 0) +
                            Number(billForm.liftFee || 0) +
                            Number(billForm.currentBill || 0) +
                            Number(billForm.parkingCharge || 0) +
                            Number(billForm.extraCharge || 0) +
                            Number(billForm.previousDue || 0)
                        ),
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">লিফট ফি (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={billForm.liftFee}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setBillForm({
                        ...billForm,
                        liftFee: valStr,
                        paidAmount: String(
                          Number(billForm.baseRent || 0) +
                            Number(valStr || 0) +
                            Number(billForm.currentBill || 0) +
                            Number(billForm.parkingCharge || 0) +
                            Number(billForm.extraCharge || 0) +
                            Number(billForm.previousDue || 0)
                        ),
                      });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-cyan-900 mb-1">কারেন্ট বিল (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={billForm.currentBill}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setBillForm({
                        ...billForm,
                        currentBill: valStr,
                        paidAmount: String(
                          Number(billForm.baseRent || 0) +
                            Number(billForm.liftFee || 0) +
                            Number(valStr || 0) +
                            Number(billForm.parkingCharge || 0) +
                            Number(billForm.extraCharge || 0) +
                            Number(billForm.previousDue || 0)
                        ),
                      });
                    }}
                    className="w-full px-3 py-2 bg-cyan-50/50 border border-cyan-300 rounded-xl text-sm font-black font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-indigo-900 mb-1">পার্কিং চার্জ (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={billForm.parkingCharge}
                    onChange={(e) => {
                      const valStr = e.target.value;
                      setBillForm({
                        ...billForm,
                        parkingCharge: valStr,
                        paidAmount: String(
                          Number(billForm.baseRent || 0) +
                            Number(billForm.liftFee || 0) +
                            Number(billForm.currentBill || 0) +
                            Number(valStr || 0) +
                            Number(billForm.extraCharge || 0) +
                            Number(billForm.previousDue || 0)
                        ),
                      });
                    }}
                    className="w-full px-3 py-2 bg-indigo-50/50 border border-indigo-300 rounded-xl text-sm font-black font-mono"
                  />
                </div>
              </div>

              {/* Extra / Hidden Charge Section */}
              <div className="p-3.5 bg-blue-50/60 rounded-2xl border border-blue-200 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-[11px] text-slate-700 font-bold block mb-1">
                      অতিরিক্ত চার্জ (৳):
                    </span>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={billForm.extraCharge}
                      onChange={(e) => {
                        const valStr = e.target.value;
                        setBillForm({
                          ...billForm,
                          extraCharge: valStr,
                          paidAmount: String(
                            Number(billForm.baseRent || 0) +
                              Number(billForm.liftFee || 0) +
                              Number(billForm.currentBill || 0) +
                              Number(billForm.parkingCharge || 0) +
                              Number(valStr || 0) +
                              Number(billForm.previousDue || 0)
                          ),
                        });
                      }}
                      className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-sm font-black font-mono"
                    />
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-700 font-bold block mb-1">
                      অতিরিক্ত চার্জের বিবরণ:
                    </span>
                    <input
                      type="text"
                      value={billForm.extraChargeLabel}
                      onChange={(e) => setBillForm({ ...billForm, extraChargeLabel: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Previous Due (Admin manual) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    পূর্বের বকেয়া (Previous Due — ম্যানুয়াল এন্ট্রি):
                  </label>
                  <span className="text-[10px] text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                    অ্যাডমিন পরিবর্তনযোগ্য
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={billForm.previousDue}
                  onChange={(e) => {
                    const valStr = e.target.value;
                    setBillForm({
                      ...billForm,
                      previousDue: valStr,
                      paidAmount: String(
                        Number(billForm.baseRent || 0) +
                          Number(billForm.liftFee || 0) +
                          Number(billForm.currentBill || 0) +
                          Number(billForm.parkingCharge || 0) +
                          Number(billForm.extraCharge || 0) +
                          Number(valStr || 0)
                      ),
                    });
                  }}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-black text-red-700 font-mono"
                />
              </div>

              {/* Live Calculation Box */}
              {(() => {
                const totalPayable =
                  Number(billForm.baseRent || 0) +
                  Number(billForm.liftFee || 0) +
                  Number(billForm.currentBill || 0) +
                  Number(billForm.parkingCharge || 0) +
                  Number(billForm.extraCharge || 0) +
                  Number(billForm.previousDue || 0);
                const paidNum = billForm.paidAmount === '' ? 0 : Number(billForm.paidAmount);
                const balanceDue = Math.max(0, totalPayable - paidNum);

                return (
                  <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-2 text-xs">
                    <div className="flex justify-between text-slate-300">
                      <span>সর্বমোট প্রদেয় বিল (Total Payable):</span>
                      <span className="font-mono font-black text-base text-amber-300">
                        {formatMoney(totalPayable)}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-800 flex flex-col xs:flex-row xs:items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">
                        পরিশোধিত টাকা (বাধ্যতামূলক) <span className="text-red-400">*</span>:
                      </span>
                      <input
                        type="number"
                        min="0"
                        required
                        value={billForm.paidAmount}
                        onChange={(e) => setBillForm({ ...billForm, paidAmount: e.target.value })}
                        className="w-full xs:w-36 py-2 px-3 bg-slate-800 border-2 border-emerald-500 rounded-lg text-emerald-400 font-mono font-black text-right text-sm focus:outline-none min-h-[42px]"
                      />
                    </div>
                    {balanceDue > 0 ? (
                      <div className="pt-2 space-y-2 border-t border-slate-800">
                        <div className="flex justify-between text-amber-300 font-black">
                          <span>অবশিষ্ট বকেয়া (Remaining Due):</span>
                          <span className="font-mono">{formatMoney(balanceDue)}</span>
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-amber-100 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={billForm.addRemainingToDue}
                            onChange={(e) =>
                              setBillForm({ ...billForm, addRemainingToDue: e.target.checked })
                            }
                            className="w-3.5 h-3.5 rounded text-amber-500"
                          />
                          <span>
                            অবশিষ্ট {formatMoney(balanceDue)} বকেয়াতে যুক্ত করুন (সিস্টেম সতর্কতাসহ)
                          </span>
                        </label>
                      </div>
                    ) : (
                      <div className="flex justify-between text-emerald-400 font-bold pt-1">
                        <span>অবস্থা:</span>
                        <span>সম্পূর্ণ পরিশোধিত (Paid)</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Payment Method & Reference */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                  <select
                    value={billForm.paymentMethod}
                    onChange={(e) => setBillForm({ ...billForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold"
                  >
                    <option value="CASH">ক্যাশ (নগদ টাকা)</option>
                    <option value="BKASH">bKash (বিকাশ)</option>
                    <option value="NAGAD">Nagad (নগদ)</option>
                    <option value="ROCKET">Rocket (রকেট)</option>
                    <option value="BANK_TRANSFER">ব্যাংক ট্রান্সফার</option>
                    <option value="CHEQUE">চেক</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    রেফারেন্স / TrxID (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    placeholder="যেমন: Trx-928374"
                    value={billForm.referenceNo}
                    onChange={(e) => setBillForm({ ...billForm, referenceNo: e.target.value })}
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="pt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setBillReportModalOpen(false)}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-blue-900 hover:bg-blue-800 text-white rounded-xl font-black text-xs transition shadow-md cursor-pointer min-h-[44px] inline-flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4 text-amber-300" />
                  <span>ভাড়ার রশিদ তৈরি ও দেখুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* RENT DETAILS MODAL (Building View -> History from Move-In Date)           */}
      {/* ========================================================================= */}
      <RentDetailsModal
        key={liveRentDetailsFlat ? `rent-${liveRentDetailsFlat.id}` : 'rent-closed'}
        isOpen={Boolean(liveRentDetailsFlat)}
        flat={liveRentDetailsFlat}
        tenant={liveRentDetailsFlat ? getActiveTenantForFlat(liveRentDetailsFlat) : null}
        payments={payments}
        dueSummary={
          liveRentDetailsFlat
            ? duesData?.flats?.find((df: any) => df.flatId === liveRentDetailsFlat.id)
            : null
        }
        onClose={() => setRentDetailsFlat(null)}
        onViewReceipt={handleViewReceipt}
        onOpenDueModal={openDueModal}
        onDataChanged={async (msg) => {
          showToast(msg);
          await fetchData(true);
        }}
        triggerPasswordConfirm={triggerActionWithPasswordConfirmation}
      />

      {/* ========================================================================= */}
      {/* DOCUMENT VIEWER MODAL (Admin Only)                                        */}
      {/* ========================================================================= */}
      <DocumentViewerModal
        doc={viewingDoc?.doc || null}
        unitLabel={viewingDoc?.unitLabel}
        onClose={() => setViewingDoc(null)}
      />

      {/* ========================================================================= */}
      {/* PASSWORD CONFIRMATION MODAL (CONFIRM ANY DATA CHANGE)                     */}
      {/* ========================================================================= */}
      {passwordModalOpen && pendingAction && (
        <div className="fixed inset-0 z-[99] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl p-4 sm:p-7 max-w-md w-full shadow-2xl border-2 border-blue-900 sm:my-auto max-h-[92dvh] sm:max-h-[94vh] overflow-y-auto overscroll-contain safe-pb">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => {
                  setPasswordModalOpen(false);
                  setPendingAction(null);
                  setConfirmPasswordInput('');
                  setPasswordVerificationError('');
                }}
                disabled={isVerifyingPassword}
                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-900 font-bold text-xs cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-blue-900" />
                <span>ফিরে যান</span>
              </button>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-blue-100 border border-blue-200 flex items-center justify-center mx-auto mb-4 text-blue-900">
              <Lock className="w-6 h-6" />
            </div>

            <div className="text-center space-y-2 mb-5">
              <span className="px-3 py-0.5 rounded-full font-black text-[11px] uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
                নিরাপত্তা যাচাইকরণ (Security Confirmation)
              </span>
              <h3 className="text-lg font-black text-slate-900">{pendingAction.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200 font-medium">
                {pendingAction.description}
              </p>
            </div>

            <form onSubmit={handleVerifyPasswordAndExecute} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-900" />
                  <span>তথ্য পরিবর্তন নিশ্চিত করতে অ্যাডমিন পাসওয়ার্ড দিন:</span>
                </label>
                <input
                  type="password"
                  autoFocus
                  required
                  value={confirmPasswordInput}
                  onChange={(e) => {
                    setConfirmPasswordInput(e.target.value);
                    if (passwordVerificationError) setPasswordVerificationError('');
                  }}
                  placeholder="অ্যাডমিন পাসওয়ার্ড লিখুন"
                  className="w-full px-3.5 py-2.5 bg-white border-2 border-slate-300 rounded-xl text-sm font-medium focus:border-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 min-h-[44px]"
                />
                {passwordVerificationError && (
                  <p className="text-xs font-bold text-red-600 mt-2 bg-red-50 p-2 rounded-lg border border-red-200">
                    {passwordVerificationError}
                  </p>
                )}
              </div>

              <div className="pt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordModalOpen(false);
                    setPendingAction(null);
                    setConfirmPasswordInput('');
                    setPasswordVerificationError('');
                  }}
                  disabled={isVerifyingPassword}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold text-xs transition cursor-pointer min-h-[44px]"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isVerifyingPassword || !confirmPasswordInput}
                  className="flex-1 py-2.5 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-xl font-black text-xs transition shadow-md cursor-pointer min-h-[44px] flex items-center justify-center gap-2"
                >
                  {isVerifyingPassword ? (
                    <span>যাচাই হচ্ছে...</span>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 text-amber-300" />
                      <span>পাসওয়ার্ড দিয়ে নিশ্চিত করুন</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* RECEIPT / INVOICE MODAL                                                   */}
      {/* ========================================================================= */}
      <ReceiptModal receipt={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
    </div>
  );
}
