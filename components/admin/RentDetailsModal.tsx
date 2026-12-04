'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Plus,
  Edit,
  Trash2,
  AlertTriangle,
  FileText,
  CheckCircle2,
  Zap,
  Car,
  Wallet,
  ArrowLeft,
} from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  BENGALI_MONTHS,
  formatMonthLabelBn,
  formatUnitLabel,
  normalizeWhatsAppPhone,
} from '@/lib/units';
import { toBanglaDigits } from '@/lib/numbers';

interface RentDetailsModalProps {
  isOpen: boolean;
  flat: any;
  tenant: any;
  payments: any[];
  dueSummary: any;
  onClose: () => void;
  onViewReceipt: (receiptNo: string) => void;
  onOpenDueModal: (flat: any) => void;
  onDataChanged: (message: string) => Promise<void>;
  triggerPasswordConfirm: (
    title: string,
    description: string,
    execute: () => Promise<void>
  ) => void;
}

function parsePaymentMeta(p: any) {
  let meta: any = null;
  if (p.notes) {
    try {
      meta = JSON.parse(p.notes);
    } catch {
      meta = null;
    }
  }
  const baseRent = Number(p.baseRent ?? meta?.baseRent ?? 0);
  const liftFee = Number(p.liftFee ?? meta?.liftFee ?? 0);
  const currentBill = Number(p.currentBill ?? meta?.currentBill ?? 0);
  const parkingCharge = Number(p.parkingCharge ?? meta?.parkingCharge ?? 0);
  const extraCharge = Number(p.extraCharge ?? meta?.extraCharge ?? 0);
  const previousDue = Number(p.previousDue ?? meta?.previousDue ?? 0);
  const paidAmount = Number(p.amount ?? meta?.paidAmount ?? 0);
  const totalPayable = Number(
    p.totalPayable ??
      meta?.totalPayable ??
      (baseRent + liftFee + currentBill + parkingCharge + extraCharge + previousDue || paidAmount)
  );
  const remainingAmount = Number(
    p.remainingAmount ?? meta?.balanceDue ?? Math.max(0, totalPayable - paidAmount)
  );
  const hasDate = p.hasDate !== undefined ? Boolean(p.hasDate) : meta?.hasDate !== false;
  const day = meta?.day ?? null;
  const billingPeriod = p.billingPeriod || meta?.billingPeriod || formatMonthLabelBn(p.month);

  return {
    baseRent,
    liftFee,
    currentBill,
    parkingCharge,
    extraCharge,
    extraChargeLabel: p.extraChargeLabel || meta?.extraChargeLabel || 'অতিরিক্ত চার্জ',
    previousDue,
    paidAmount,
    totalPayable,
    remainingAmount,
    hasDate,
    day,
    formattedDate:
      meta?.formattedDate ||
      (hasDate
        ? new Date(p.paidOn).toLocaleDateString('bn-BD')
        : `${billingPeriod} (তারিখ ঐচ্ছিক)`),
    billingPeriod,
    adminNote: meta?.adminNote || (meta ? '' : p.notes || ''),
  };
}

export default function RentDetailsModal({
  isOpen,
  flat,
  tenant,
  payments,
  dueSummary,
  onClose,
  onViewReceipt,
  onOpenDueModal,
  onDataChanged,
  triggerPasswordConfirm,
}: RentDetailsModalProps) {
  const { formatMoney } = useLanguage();
  const [showPreMoveIn, setShowPreMoveIn] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);

  const currentNow = new Date();
  const currentYear = currentNow.getFullYear();
  const currentMonthNum = currentNow.getMonth() + 1;
  const defaultMonth = `${currentYear}-${String(currentMonthNum).padStart(2, '0')}`;

  const toNumStr = (val: unknown) => {
    const num = Number(val || 0);
    return num === 0 ? '' : String(num);
  };

  const initBase = Number(flat?.baseRent || 0);
  const initLift = Number(flat?.liftFee || 0);
  const initCurr = Number(flat?.currentBill || 0);
  const initPark = Number(flat?.parkingCharge || 0);
  const initDue = Number(flat?.manualDue ?? dueSummary?.totalDue ?? 0);

  const [formState, setFormState] = useState({
    month: defaultMonth,
    day: '',
    baseRent: toNumStr(initBase),
    liftFee: toNumStr(initLift),
    currentBill: toNumStr(initCurr),
    parkingCharge: toNumStr(initPark),
    extraCharge: '',
    extraChargeLabel: 'অতিরিক্ত চার্জ',
    previousDue: toNumStr(initDue),
    paidAmount: String(initBase + initLift + initCurr + initPark + initDue),
    method: 'CASH',
    referenceNo: '',
    notes: '',
    addRemainingToDue: true,
  });

  const moveInMonthStr = useMemo(() => {
    if (!tenant?.moveInDate) return null;
    const d = new Date(tenant.moveInDate);
    if (isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, [tenant]);

  // All payments for this flat sorted chronologically (latest first)
  const flatPayments = useMemo(() => {
    if (!flat) return [];
    return payments
      .filter((p) => p.flatId === flat.id && !p.isDeleted)
      .sort((a, b) => {
        if (a.month !== b.month) return b.month.localeCompare(a.month);
        return new Date(b.paidOn).getTime() - new Date(a.paidOn).getTime();
      });
  }, [payments, flat]);

  const visiblePayments = useMemo(() => {
    if (showPreMoveIn || !moveInMonthStr) return flatPayments;
    return flatPayments.filter((p) => p.month >= moveInMonthStr);
  }, [flatPayments, moveInMonthStr, showPreMoveIn]);

  // Month-by-month timeline from Move-in Date to current month (up to 48 recent months)
  const timelineMonths = useMemo(() => {
    if (!moveInMonthStr) return [];
    const [sy, sm] = moveInMonthStr.split('-').map(Number);
    const list: { month: string; label: string; status: 'PAID' | 'PARTIAL' | 'NONE'; totalPaid: number }[] = [];

    let y = sy;
    let m = sm;
    let guard = 0;
    while ((y < currentYear || (y === currentYear && m <= currentMonthNum)) && guard < 48) {
      const mStr = `${y}-${String(m).padStart(2, '0')}`;
      const monthPayments = flatPayments.filter((p) => p.month === mStr);
      let totalPaid = 0;
      let hasPartial = false;
      for (const mp of monthPayments) {
        const parsed = parsePaymentMeta(mp);
        totalPaid += parsed.paidAmount;
        if (parsed.remainingAmount > 0) hasPartial = true;
      }
      list.push({
        month: mStr,
        label: formatMonthLabelBn(mStr),
        status: monthPayments.length === 0 ? 'NONE' : hasPartial ? 'PARTIAL' : 'PAID',
        totalPaid,
      });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
      guard++;
    }
    return list.reverse();
  }, [moveInMonthStr, flatPayments, currentYear, currentMonthNum]);

  if (!isOpen || !flat) return null;

  const unitTitle = formatUnitLabel(flat, 'bn');
  const currentManualDue = Number(flat.manualDue ?? dueSummary?.totalDue ?? 0);
  const pendingAlert = Number(flat.pendingDueAlert || 0);
  const advanceGiven = Number(tenant?.advanceAmount || tenant?.leases?.[0]?.securityDeposit || 0);

  const formTotalPayable =
    Number(formState.baseRent || 0) +
    Number(formState.liftFee || 0) +
    Number(formState.currentBill || 0) +
    Number(formState.parkingCharge || 0) +
    Number(formState.extraCharge || 0) +
    Number(formState.previousDue || 0);

  const formPaidVal = formState.paidAmount === '' ? 0 : Number(formState.paidAmount);
  const formRemaining = Math.max(0, formTotalPayable - formPaidVal);

  const startNewEntryForMonth = (targetMonth: string) => {
    const base = Number(flat.baseRent || 0);
    const lift = Number(flat.liftFee || 0);
    const curr = Number(flat.currentBill || 0);
    const park = Number(flat.parkingCharge || 0);
    setEditingPaymentId(null);
    setFormState({
      month: targetMonth,
      day: '',
      baseRent: toNumStr(base),
      liftFee: toNumStr(lift),
      currentBill: toNumStr(curr),
      parkingCharge: toNumStr(park),
      extraCharge: '',
      extraChargeLabel: 'অতিরিক্ত চার্জ',
      previousDue: toNumStr(currentManualDue),
      paidAmount: String(base + lift + curr + park + currentManualDue),
      method: 'CASH',
      referenceNo: '',
      notes: '',
      addRemainingToDue: true,
    });
    setShowAddForm(true);
  };

  const startEditEntry = (payment: any) => {
    const parsed = parsePaymentMeta(payment);
    setEditingPaymentId(payment.id);
    setFormState({
      month: payment.month,
      day: parsed.hasDate && parsed.day ? String(parsed.day) : '',
      baseRent: toNumStr(parsed.baseRent),
      liftFee: toNumStr(parsed.liftFee),
      currentBill: toNumStr(parsed.currentBill),
      parkingCharge: toNumStr(parsed.parkingCharge),
      extraCharge: toNumStr(parsed.extraCharge),
      extraChargeLabel: parsed.extraChargeLabel,
      previousDue: toNumStr(parsed.previousDue),
      paidAmount: String(parsed.paidAmount),
      method: payment.method || 'CASH',
      referenceNo: payment.referenceNo || '',
      notes: parsed.adminNote || '',
      addRemainingToDue: false,
    });
    setShowAddForm(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (formState.paidAmount === '' || isNaN(Number(formState.paidAmount)) || Number(formState.paidAmount) < 0) {
      alert('পরিশোধিত টাকার পরিমাণ দেওয়া বাধ্যতামূলক');
      return;
    }

    const actionTitle = editingPaymentId
      ? 'ভাড়ার এন্ট্রি পরিবর্তন নিশ্চিতকরণ'
      : 'নতুন ভাড়ার হিসাব সংরক্ষণ নিশ্চিতকরণ';
    const actionDesc = editingPaymentId
      ? `${unitTitle} এর ${formatMonthLabelBn(formState.month)} এর এন্ট্রি পরিবর্তন করতে অ্যাডমিন পাসওয়ার্ড দিন।`
      : `${unitTitle} এর ${formatMonthLabelBn(formState.month)} এর জন্য ৳${Number(formState.paidAmount).toLocaleString('en-IN')} পরিশোধ সংরক্ষণ করতে অ্যাডমিন পাসওয়ার্ড দিন।`;

    triggerPasswordConfirm(actionTitle, actionDesc, async () => {
      try {
        const [yStr, mStr] = formState.month.split('-');
        const mIdx = Math.max(0, Math.min(11, parseInt(mStr, 10) - 1));
        const bnMonthName = BENGALI_MONTHS[mIdx];

        const url = editingPaymentId ? `/api/payments/${editingPaymentId}` : '/api/payments';
        const method = editingPaymentId ? 'PATCH' : 'POST';

        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            flatId: flat.id,
            month: formState.month,
            day: formState.day ? Number(formState.day) : null,
            monthName: bnMonthName,
            year: Number(yStr),
            baseRent: Number(formState.baseRent),
            liftFee: Number(formState.liftFee),
            currentBill: Number(formState.currentBill),
            parkingCharge: Number(formState.parkingCharge),
            extraCharge: Number(formState.extraCharge),
            extraChargeLabel: formState.extraChargeLabel,
            previousDue: Number(formState.previousDue),
            paidAmount: Number(formState.paidAmount),
            method: formState.method,
            referenceNo: formState.referenceNo,
            notes: formState.notes,
            addRemainingToDue: formState.addRemainingToDue,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setShowAddForm(false);
          setEditingPaymentId(null);
          await onDataChanged(data.message || 'ভাড়ার তথ্য সফলভাবে সংরক্ষিত হয়েছে।');
        } else {
          alert(data.error || 'সংরক্ষণ করা যায়নি');
        }
      } catch {
        alert('সার্ভারে যোগাযোগ করা সম্ভব হয়নি');
      }
    });
  };

  const handleDeleteEntry = (payment: any) => {
    triggerPasswordConfirm(
      'ভাড়ার এন্ট্রি অপসারণ নিশ্চিতকরণ',
      `${unitTitle} এর রসিদ নং ${payment.receiptNo} (${formatMonthLabelBn(payment.month)}) মুছে ফেলতে অ্যাডমিন পাসওয়ার্ড দিন।`,
      async () => {
        try {
          const res = await fetch(`/api/payments/${payment.id}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok) {
            await onDataChanged(data.message || 'এন্ট্রি মুছে ফেলা হয়েছে।');
          } else {
            alert(data.error || 'মুছে ফেলা যায়নি');
          }
        } catch {
          alert('সার্ভারে যোগাযোগ করা যায়নি');
        }
      }
    );
  };

  const handleSendRowWhatsApp = (payment: any) => {
    const parsed = parsePaymentMeta(payment);
    const waPhone = normalizeWhatsAppPhone(tenant?.phone);
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/receipt/${payment.receiptNo}`;
    const msg = [
      `🏢 *সাঈদী টাওয়ার — ভাড়ার হিসাব ও রসিদ*`,
      `ইউনিট: *${unitTitle}*`,
      `ভাড়াটিয়া: *${tenant?.fullNameBn || 'সম্মানিত বাসিন্দা'}*`,
      `মাস: *${parsed.billingPeriod}*`,
      `রসিদ নং: *${payment.receiptNo}*`,
      `--------------------------------`,
      `• মূল ভাড়া: ${formatMoney(parsed.baseRent)}`,
      ...(parsed.liftFee > 0 ? [`• লিফট ফি: ${formatMoney(parsed.liftFee)}`] : []),
      ...(parsed.currentBill > 0 ? [`• কারেন্ট বিল: ${formatMoney(parsed.currentBill)}`] : []),
      ...(parsed.parkingCharge > 0 ? [`• পার্কিং চার্জ: ${formatMoney(parsed.parkingCharge)}`] : []),
      ...(parsed.extraCharge > 0 ? [`• ${parsed.extraChargeLabel}: ${formatMoney(parsed.extraCharge)}`] : []),
      ...(parsed.previousDue > 0 ? [`• পূর্বের বকেয়া: ${formatMoney(parsed.previousDue)}`] : []),
      `• সর্বমোট বিল: ${formatMoney(parsed.totalPayable)}`,
      `• পরিশোধিত: *${formatMoney(parsed.paidAmount)}*`,
      parsed.remainingAmount > 0
        ? `• অবশিষ্ট বকেয়া: *${formatMoney(parsed.remainingAmount)}*`
        : `• অবস্থা: সম্পূর্ণ পরিশোধিত ✅`,
      `--------------------------------`,
      `📄 রসিদ দেখুন ও ডাউনলোড করুন: ${url}`,
    ].join('\n');

    const waUrl = waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-200 max-h-[94dvh] sm:max-h-[94vh] overflow-hidden flex flex-col sm:my-auto overscroll-contain safe-pb">
        {/* Modal Header */}
        <div className="bg-[#0B1528] text-white px-4 sm:px-5 py-3.5 sm:py-4 flex items-start sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs">
                {unitTitle}
              </span>
              <h3 className="text-sm sm:text-lg font-black">
                ভাড়ার বিস্তারিত হিসাব ও লেজার (Rent Details)
              </h3>
            </div>
            <p className="text-[11px] sm:text-xs text-blue-200 mt-1">
              {tenant
                ? `ভাড়াটিয়া: ${tenant.fullNameBn} (${tenant.phone}) • ওঠার তারিখ: ${
                    tenant.moveInDate ? new Date(tenant.moveInDate).toLocaleDateString('bn-BD') : '—'
                  } — চলমান`
                : 'বর্তমানে খালি (To Let) — পূর্ববর্তী ও ম্যানুয়াল রেকর্ড'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white cursor-pointer min-h-[40px] inline-flex items-center gap-1.5 text-xs font-bold shrink-0"
            aria-label="ফিরে যান"
          >
            <ArrowLeft className="w-4 h-4 text-amber-300" />
            <span>ফিরে যান</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4 sm:space-y-5 overscroll-contain">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block text-[11px]">মূল ভাড়া</span>
              <strong className="font-mono font-black text-slate-900 text-sm">
                {formatMoney(flat.baseRent || 0)}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
              <span className="text-amber-800 block text-[11px]">লিফট ফি</span>
              <strong className="font-mono font-black text-amber-900 text-sm">
                {formatMoney(flat.liftFee || 0)}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-cyan-50/70 border border-cyan-200">
              <span className="text-cyan-900 block text-[11px] flex items-center gap-1">
                <Zap className="w-3 h-3" /> কারেন্ট বিল
              </span>
              <strong className="font-mono font-black text-cyan-950 text-sm">
                {formatMoney(flat.currentBill || 0)}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
              <span className="text-indigo-900 block text-[11px] flex items-center gap-1">
                <Car className="w-3 h-3" /> পার্কিং চার্জ
              </span>
              <strong className="font-mono font-black text-indigo-950 text-sm">
                {formatMoney(flat.parkingCharge || 0)}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-emerald-800 block text-[11px]">অগ্রিম জামানত</span>
              <strong className="font-mono font-black text-emerald-900 text-sm">
                {formatMoney(advanceGiven)}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-red-50/70 border border-red-200">
              <span className="text-red-800 block text-[11px]">বর্তমান বকেয়া</span>
              <strong className="font-mono font-black text-red-700 text-sm">
                {formatMoney(currentManualDue)}
              </strong>
            </div>
          </div>

          {/* System Remaining Due Alert Banner */}
          {pendingAlert > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-black text-amber-950">
                    সিস্টেম বকেয়া সতর্কবার্তা: অবশিষ্ট {formatMoney(pendingAlert)}
                  </p>
                  <p className="text-amber-900 mt-0.5">
                    {flat.pendingDueNote ||
                      `আংশিক পরিশোধের পর অবশিষ্ট ${formatMoney(pendingAlert)} বকেয়াতে রয়েছে। আপনি চাইলে ম্যানুয়ালি বকেয়া পরিবর্তন/সমন্বয় করতে পারেন।`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenDueModal(flat)}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-xl text-xs transition cursor-pointer shrink-0"
              >
                বকেয়া ম্যানুয়ালি পরিচালনা করুন
              </button>
            </div>
          )}

          {/* Month Coverage Timeline from Move-in Date to Present */}
          {timelineMonths.length > 0 && (
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-slate-900">
                  <Calendar className="w-4 h-4 text-blue-900" />
                  <span>
                    ওঠার তারিখ থেকে চলমান মাসভিত্তিক হিসাব ({formatMonthLabelBn(moveInMonthStr)} — বর্তমান)
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  যেকোনো মাসে ক্লিক করে ভাড়া যোগ করুন
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-1">
                {timelineMonths.map((tm) => (
                  <button
                    key={tm.month}
                    type="button"
                    onClick={() => startNewEntryForMonth(tm.month)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                      tm.status === 'PAID'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                        : tm.status === 'PARTIAL'
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-white border-slate-300 text-slate-600 hover:border-blue-900 hover:text-blue-900'
                    }`}
                  >
                    <span>{tm.label}</span>
                    {tm.totalPaid > 0 && (
                      <span className="font-mono text-[10px] opacity-80">
                        ({formatMoney(tm.totalPaid)})
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => startNewEntryForMonth(defaultMonth)}
                className="px-4 py-2.5 min-h-[42px] bg-blue-900 hover:bg-blue-800 text-white font-black text-xs rounded-xl inline-flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4 text-amber-300" />
                <span>নতুন মাসিক ভাড়ার হিসাব যোগ</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenDueModal(flat)}
                className="px-3.5 py-2.5 min-h-[42px] bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-300" />
                <span>বকেয়া যোগ / এডিট</span>
              </button>
            </div>

            {moveInMonthStr && flatPayments.length > visiblePayments.length && (
              <button
                type="button"
                onClick={() => setShowPreMoveIn(!showPreMoveIn)}
                className="text-xs font-bold text-blue-900 hover:underline cursor-pointer"
              >
                {showPreMoveIn
                  ? 'শুধু ওঠার তারিখের পরের রেকর্ড দেখুন'
                  : `পূর্ববর্তী সকল রেকর্ডও দেখুন (${toBanglaDigits(flatPayments.length)})`}
              </button>
            )}
          </div>

          {/* Add / Edit Rent Entry Form */}
          {showAddForm && (
            <form
              onSubmit={handleSaveEntry}
              className="bg-blue-50/50 border-2 border-blue-200 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-blue-200 pb-2.5">
                <h4 className="font-black text-sm text-blue-950">
                  {editingPaymentId ? 'ভাড়ার এন্ট্রি সংশোধন' : 'নতুন ভাড়ার হিসাব এন্ট্রি'}
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setEditingPaymentId(null);
                  }}
                  className="px-3 py-1.5 min-h-[36px] rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ফিরে যান</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    ভাড়ার মাস ও বছর <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="month"
                    required
                    value={formState.month}
                    onChange={(e) => setFormState({ ...formState, month: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    তারিখ / দিন (বাধ্যতামূলক নয়)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    placeholder="ঐচ্ছিক (যেমন: 5 বা খালি রাখুন)"
                    value={formState.day}
                    onChange={(e) => setFormState({ ...formState, day: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">পেমেন্ট মাধ্যম</label>
                  <select
                    value={formState.method}
                    onChange={(e) => setFormState({ ...formState, method: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold"
                  >
                    <option value="CASH">ক্যাশ (Cash)</option>
                    <option value="BKASH">bKash</option>
                    <option value="NAGAD">Nagad</option>
                    <option value="ROCKET">Rocket</option>
                    <option value="BANK_TRANSFER">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">মূল ভাড়া (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.baseRent}
                    onChange={(e) => setFormState({ ...formState, baseRent: e.target.value })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">লিফট ফি (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.liftFee}
                    onChange={(e) => setFormState({ ...formState, liftFee: e.target.value })}
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-cyan-900 mb-1">কারেন্ট বিল (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.currentBill}
                    onChange={(e) =>
                      setFormState({ ...formState, currentBill: e.target.value })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-cyan-300 rounded-xl font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-indigo-900 mb-1">পার্কিং চার্জ (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.parkingCharge}
                    onChange={(e) =>
                      setFormState({ ...formState, parkingCharge: e.target.value })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-indigo-300 rounded-xl font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">অতিরিক্ত চার্জ (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.extraCharge}
                    onChange={(e) =>
                      setFormState({ ...formState, extraCharge: e.target.value })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-red-700 mb-1">পূর্বের বকেয়া (৳)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={formState.previousDue}
                    onChange={(e) =>
                      setFormState({ ...formState, previousDue: e.target.value })
                    }
                    className="w-full px-2.5 py-2 bg-white border border-red-300 rounded-xl font-bold font-mono text-red-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end text-xs">
                <div className="p-3 rounded-xl bg-slate-900 text-white">
                  <span className="text-slate-300 block text-[11px]">সর্বমোট বিল:</span>
                  <strong className="font-mono font-black text-base text-amber-300">
                    {formatMoney(formTotalPayable)}
                  </strong>
                </div>

                <div>
                  <label className="block font-black text-emerald-900 mb-1">
                    কত টাকা পরিশোধ করেছে (বাধ্যতামূলক) <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    placeholder="যেমন: 10000"
                    value={formState.paidAmount}
                    onChange={(e) => setFormState({ ...formState, paidAmount: e.target.value })}
                    className="w-full px-3 py-2.5 bg-white border-2 border-emerald-500 rounded-xl font-black text-sm font-mono text-emerald-800"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">নোট / রেফারেন্স (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="যেমন: TrxID বা মন্তব্য"
                    value={formState.notes}
                    onChange={(e) => setFormState({ ...formState, notes: e.target.value })}
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              {/* Partial payment warning & manual vs auto বকেয়া selection */}
              {formRemaining > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-black text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      আংশিক পরিশোধ! অবশিষ্ট {formatMoney(formRemaining)} টাকা বাকি রয়েছে।
                    </span>
                  </div>
                  {!editingPaymentId && (
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={formState.addRemainingToDue}
                        onChange={(e) =>
                          setFormState({ ...formState, addRemainingToDue: e.target.checked })
                        }
                        className="w-4 h-4 rounded text-amber-600"
                      />
                      <span>
                        অবশিষ্ট {formatMoney(formRemaining)} স্বয়ংক্রিয়ভাবে বকেয়াতে যোগ করুন এবং সিস্টেম নোটিশ দেখান (আনচেক করলে শুধু নোটিশ থাকবে, আপনি ম্যানুয়ালি যোগ করবেন)
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setEditingPaymentId(null);
                  }}
                  className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-white border border-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-initial px-5 py-2.5 min-h-[42px] bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black cursor-pointer shadow-xs"
                >
                  {editingPaymentId ? 'সংশোধন সংরক্ষণ করুন' : 'হিসাব সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          )}

          {/* Ledger Table (Desktop) + Card List (Mobile) */}
          <div className="rounded-2xl border border-slate-200 overflow-hidden">
            <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h4 className="font-black text-xs sm:text-sm text-slate-900">
                সংরক্ষিত ভাড়ার তালিকা ({toBanglaDigits(visiblePayments.length)} টি এন্ট্রি)
              </h4>
            </div>

            {visiblePayments.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                এই সময়ের মধ্যে এখনো কোনো ভাড়ার হিসাব সংরক্ষিত নেই। উপরের বাটনে ক্লিক করে প্রথম হিসাব যোগ করুন।
              </div>
            ) : (
              <>
                {/* Mobile Cards (< md) */}
                <div className="md:hidden divide-y divide-slate-200 bg-white">
                  {visiblePayments.map((p) => {
                    const parsed = parsePaymentMeta(p);
                    return (
                      <div key={p.id} className="p-3.5 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-black text-sm text-slate-900 block">
                              {parsed.billingPeriod}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {parsed.hasDate ? parsed.formattedDate : 'তারিখ উল্লেখ নেই'} •{' '}
                              <span className="font-mono text-blue-900 font-bold">{p.receiptNo}</span>
                            </span>
                          </div>
                          {parsed.remainingAmount > 0 ? (
                            <span className="text-red-700 bg-red-50 px-2 py-0.5 rounded-lg border border-red-200 font-mono font-black text-[11px] shrink-0">
                              বাকি {formatMoney(parsed.remainingAmount)}
                            </span>
                          ) : (
                            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200 inline-flex items-center gap-1 text-[11px] font-bold shrink-0">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>পরিশোধিত</span>
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                          <div>
                            <span className="text-[10px] text-slate-500 block">সর্বমোট বিল</span>
                            <strong className="font-mono font-bold text-slate-900 text-xs">
                              {formatMoney(parsed.totalPayable)}
                            </strong>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-emerald-700 block">পরিশোধিত</span>
                            <strong className="font-mono font-black text-emerald-700 text-xs">
                              {formatMoney(parsed.paidAmount)}
                            </strong>
                          </div>
                          <div className="col-span-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/80">
                            ভাড়া {formatMoney(parsed.baseRent)}
                            {parsed.liftFee > 0 && ` • লিফট ${formatMoney(parsed.liftFee)}`}
                            {parsed.currentBill > 0 && ` • কারেন্ট ${formatMoney(parsed.currentBill)}`}
                            {parsed.parkingCharge > 0 && ` • পার্কিং ${formatMoney(parsed.parkingCharge)}`}
                            {parsed.extraCharge > 0 && ` • অতিরিক্ত ${formatMoney(parsed.extraCharge)}`}
                            {parsed.previousDue > 0 && ` • বকেয়া ${formatMoney(parsed.previousDue)}`}
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewReceipt(p.receiptNo)}
                            className="py-2 px-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>রশিদ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendRowWhatsApp(p)}
                            className="py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>পাঠান</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditEntry(p)}
                            className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>এডিট</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(p)}
                            className="py-2 px-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>মুছুন</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left min-w-[740px]">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">মাস ও তারিখ</th>
                      <th className="py-2.5 px-3">চার্জসমূহ (মূল+লিফট+কারেন্ট+পার্কিং)</th>
                      <th className="py-2.5 px-3 text-right">মোট বিল</th>
                      <th className="py-2.5 px-3 text-right">পরিশোধিত</th>
                      <th className="py-2.5 px-3 text-right">অবশিষ্ট</th>
                      <th className="py-2.5 px-3 text-center">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {visiblePayments.map((p) => {
                      const parsed = parsePaymentMeta(p);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-3 px-3">
                            <span className="font-black text-slate-900 block">
                              {parsed.billingPeriod}
                            </span>
                            <span className="text-[11px] text-slate-500 block">
                              {parsed.hasDate ? parsed.formattedDate : 'তারিখ উল্লেখ নেই'}
                            </span>
                            <span className="text-[10px] font-mono text-blue-900 font-bold">
                              {p.receiptNo}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[11px] text-slate-600 space-y-0.5">
                            <div>
                              ভাড়া: <strong className="text-slate-900">{formatMoney(parsed.baseRent)}</strong>
                              {parsed.liftFee > 0 && ` • লিফট: ${formatMoney(parsed.liftFee)}`}
                            </div>
                            {(parsed.currentBill > 0 || parsed.parkingCharge > 0 || parsed.extraCharge > 0 || parsed.previousDue > 0) && (
                              <div className="text-[10px] text-slate-500">
                                {parsed.currentBill > 0 && `কারেন্ট: ${formatMoney(parsed.currentBill)} `}
                                {parsed.parkingCharge > 0 && `• পার্কিং: ${formatMoney(parsed.parkingCharge)} `}
                                {parsed.extraCharge > 0 && `• অতিরিক্ত: ${formatMoney(parsed.extraCharge)} `}
                                {parsed.previousDue > 0 && (
                                  <span className="text-red-700 font-bold">
                                    • বকেয়া: {formatMoney(parsed.previousDue)}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                            {formatMoney(parsed.totalPayable)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-black text-emerald-700">
                            {formatMoney(parsed.paidAmount)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-black">
                            {parsed.remainingAmount > 0 ? (
                              <span className="text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200">
                                {formatMoney(parsed.remainingAmount)}
                              </span>
                            ) : (
                              <span className="text-emerald-700 inline-flex items-center gap-0.5 text-[11px]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>০</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => onViewReceipt(p.receiptNo)}
                                className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 cursor-pointer"
                                title="ইনভয়েস দেখুন / প্রিন্ট"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendRowWhatsApp(p)}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 cursor-pointer"
                                title="ভাড়াটিয়ার মোবাইলে WhatsApp করুন"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditEntry(p)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 cursor-pointer"
                                title="সংশোধন"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEntry(p)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                                title="মুছে ফেলুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      </div>
    </div>
  );
}
