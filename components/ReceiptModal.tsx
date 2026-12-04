'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  Printer,
  Download,
  CheckCircle2,
  Building2,
  Phone,
  Send,
  Copy,
  Check,
  MessageSquare,
  Share2,
  Home,
  ArrowLeft,
  Users,
} from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import { formatDateDhaka, toBanglaDigits } from '@/lib/numbers';
import {
  formatLocalPhone,
  formatUnitLabel,
  normalizeWhatsAppPhone,
  resolveBillingPeriodBn,
} from '@/lib/units';

export interface ReceiptData {
  receiptNo: string;
  flatCode: string;
  flatType?: string;
  unitLabel?: string;
  floorEn?: string;
  floorBn?: string;
  tenantNameBn?: string;
  tenantNameEn?: string;
  tenantPhone?: string;
  moveInDate?: string | Date | null;
  month?: string;
  paidOn?: string | Date;
  formattedDate?: string | null;
  hasDate?: boolean;
  billingPeriod?: string;
  day?: number | string | null;
  monthName?: string | null;
  year?: number | string | null;
  method?: string;
  referenceNo?: string | null;
  notes?: string | null;
  amount: number;
  amountInWordsBn?: string;
  baseRentPortion?: number;
  liftPortion?: number;
  currentBill?: number;
  parkingCharge?: number;
  extraCharge?: number;
  extraChargeLabel?: string;
  previousDue?: number;
  totalPayable?: number;
  paidAmount?: number;
  balanceDue?: number;
  building?: {
    nameBn?: string;
    nameEn?: string;
    addressBn?: string;
    addressEn?: string;
    phoneOwner?: string;
    phoneSecondary?: string;
  };
  [key: string]: any;
}

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
  isStandalone?: boolean;
}

export default function ReceiptModal({
  receipt,
  onClose,
  isStandalone = false,
}: ReceiptModalProps) {
  const { lang, formatMoney } = useLanguage();
  const receiptCardRef = useRef<HTMLDivElement>(null);
  const cachedPdfRef = useRef<{ receiptNo: string; file: File; blob: Blob } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [pdfReadyForReceipt, setPdfReadyForReceipt] = useState<string | null>(null);
  const [sharePendingRetry, setSharePendingRetry] = useState(false);
  const [shareNotice, setShareNotice] = useState<{
    type: 'info' | 'warning' | 'success';
    text: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editedMobileState, setEditedMobileState] = useState<{
    receiptNo: string;
    value: string;
  } | null>(null);

  const unitDisplay = useMemo(
    () =>
      receipt
        ? receipt.unitLabel ||
          formatUnitLabel({ type: receipt.flatType, code: receipt.flatCode }, 'bn')
        : '',
    [receipt]
  );

  const buildPdfForElement = async (element: HTMLElement) => {
    const imgs = Array.from(element.querySelectorAll('img'));
    await Promise.all(
      imgs.map(async (imgEl) => {
        if (!imgEl.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            imgEl.addEventListener('load', done, { once: true });
            imgEl.addEventListener('error', done, { once: true });
            setTimeout(done, 3000);
          });
        }
        if (typeof imgEl.decode === 'function') {
          await imgEl.decode().catch(() => {});
        }
      })
    );

    const { toPng } = await import('html-to-image');
    const { jsPDF } = await import('jspdf');
    const dataUrl = await toPng(element, {
      quality: 0.95,
      pixelRatio: 1.5,
      backgroundColor: '#ffffff',
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const maxWidth = pdfWidth - margin * 2;
    const maxHeight = pdfHeight - margin * 2;

    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = reject;
    });

    let imgWidth = maxWidth;
    let imgHeight = (img.height * imgWidth) / img.width;
    if (imgHeight > maxHeight) {
      imgHeight = maxHeight;
      imgWidth = (img.width * imgHeight) / img.height;
    }

    const x = (pdfWidth - imgWidth) / 2;
    const y = Math.max(margin, (pdfHeight - imgHeight) / 2);
    pdf.addImage(dataUrl, 'PNG', x, y, imgWidth, imgHeight);
    return pdf;
  };

  // Pre-render the PDF File in background when receipt opens so native mobile share fires synchronously within the user tap!
  useEffect(() => {
    if (!receipt?.receiptNo) return;
    let cancelled = false;
    const targetReceiptNo = receipt.receiptNo;
    const timer = setTimeout(async () => {
      if (cancelled || !receiptCardRef.current) return;
      try {
        const pdf = await buildPdfForElement(receiptCardRef.current);
        if (cancelled) return;
        const blob = pdf.output('blob');
        const fileName = `Sayedi-Tower-Invoice-${targetReceiptNo}.pdf`;
        const file = new File([blob], fileName, { type: 'application/pdf' });
        cachedPdfRef.current = { receiptNo: targetReceiptNo, file, blob };
        setPdfReadyForReceipt(targetReceiptNo);
      } catch {
        // Fallback to on-demand generation if background capture fails
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [receipt?.receiptNo]);

  if (!receipt) return null;

  const targetMobile =
    editedMobileState && editedMobileState.receiptNo === receipt.receiptNo
      ? editedMobileState.value
      : receipt.tenantPhone || '';
  const setTargetMobile = (val: string) =>
    setEditedMobileState({ receiptNo: receipt.receiptNo, value: val });

  const isPdfPreGenerated = pdfReadyForReceipt === receipt.receiptNo;

  const baseRentVal = Number(receipt.baseRentPortion ?? 0);
  const liftVal = Number(receipt.liftPortion ?? 0);
  const currentBillVal = Number(receipt.currentBill ?? 0);
  const parkingVal = Number(receipt.parkingCharge ?? 0);
  const extraVal = Number(receipt.extraCharge ?? 0);
  const prevDueVal = Number(receipt.previousDue ?? 0);
  const totalPayableVal = Number(
    receipt.totalPayable ?? baseRentVal + liftVal + currentBillVal + parkingVal + extraVal + prevDueVal
  );
  const paidVal = Number(receipt.paidAmount ?? receipt.amount ?? 0);
  const balanceDueVal = Number(receipt.balanceDue ?? Math.max(0, totalPayableVal - paidVal));

  const paidOnDate = receipt.paidOn || new Date();
  const displayDate =
    receipt.hasDate === false
      ? 'তারিখ উল্লেখ নেই (মাসিক বিল)'
      : receipt.formattedDate || formatDateDhaka(paidOnDate, lang);
  const displayTextDate =
    receipt.hasDate === false
      ? 'তারিখ উল্লেখ নেই'
      : receipt.formattedDate || formatDateDhaka(paidOnDate, 'bn');
  const displayMonth = resolveBillingPeriodBn({
    billingPeriod: receipt.billingPeriod,
    month: receipt.month,
    hasDate: receipt.hasDate,
    billingPeriodShifted: Boolean(receipt.billingPeriodShifted),
  }).billingPeriod;

  // Dynamic itemized rows
  const lineItems: { titleBn: string; titleEn: string; amount: number; tone?: string }[] = [
    { titleBn: 'মাসিক মূল ভাড়া', titleEn: 'Monthly Base Rent', amount: baseRentVal },
  ];
  if (liftVal > 0) {
    lineItems.push({ titleBn: 'লিফট সার্ভিস চার্জ', titleEn: 'Lift Service Charge', amount: liftVal, tone: 'amber' });
  }
  if (currentBillVal > 0) {
    lineItems.push({ titleBn: 'কারেন্ট / বিদ্যুৎ বিল', titleEn: 'Electricity / Current Bill', amount: currentBillVal, tone: 'cyan' });
  }
  if (parkingVal > 0) {
    lineItems.push({ titleBn: 'পার্কিং চার্জ', titleEn: 'Parking Charge', amount: parkingVal, tone: 'indigo' });
  }
  if (extraVal > 0) {
    lineItems.push({
      titleBn: receipt.extraChargeLabel || 'অতিরিক্ত সার্ভিস চার্জ',
      titleEn: 'Extra Charge',
      amount: extraVal,
      tone: 'blue',
    });
  }
  if (prevDueVal > 0) {
    lineItems.push({ titleBn: 'পূর্বের বকেয়া', titleEn: 'Previous Due', amount: prevDueVal, tone: 'red' });
  }

  const buildInvoiceText = () => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://www.sayedi-tower.me';
    const receiptUrl = `${origin}/receipt/${receipt.receiptNo}`;
    const flatCodeDisplay = receipt.flatCode === 'SHOP' ? 'দোকান' : receipt.flatCode;
    const specificBillLines: string[] = [];
    if (liftVal > 0) specificBillLines.push(`লিফট ফি: ${formatMoney(liftVal)}`);
    if (currentBillVal > 0) specificBillLines.push(`কারেন্ট বিল: ${formatMoney(currentBillVal)}`);
    if (parkingVal > 0) specificBillLines.push(`পার্কিং চার্জ: ${formatMoney(parkingVal)}`);
    if (extraVal > 0) {
      specificBillLines.push(
        `${receipt.extraChargeLabel || 'অতিরিক্ত চার্জ'}: ${formatMoney(extraVal)}`
      );
    }

    return [
      'সাঈদী টাওয়ার(Sayedi Tower) – ভাড়ার রশিদ',
      '',
      `ফ্ল্যাট: ${flatCodeDisplay}`,
      `ভাড়ার মাস: ${displayMonth}`,
      `পরিশোধের তারিখ: ${displayTextDate}`,
      `বাড়ি ভাড়া: ${formatMoney(baseRentVal)}`,
      ...specificBillLines,
      `পূর্বের বকেয়া: ${formatMoney(prevDueVal)}`,
      `মোট: ${formatMoney(totalPayableVal)}`,
      `বকেয়া: ${formatMoney(balanceDueVal)}`,
      '',
      `রশিদ দেখুন (PDF): ${receiptUrl}`,
      '',
      'ধন্যবাদ।',
    ].join('\n');
  };

  const handlePrint = () => {
    window.print();
  };

  const generatePdfDocument = async () => {
    const element = receiptCardRef.current;
    if (!element) throw new Error('Receipt card not ready');
    return buildPdfForElement(element);
  };

  const handleDownload = async () => {
    if (!receiptCardRef.current || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const fileName = `Sayedi-Tower-Invoice-${receipt.receiptNo}.pdf`;
      if (cachedPdfRef.current?.receiptNo === receipt.receiptNo) {
        const url = URL.createObjectURL(cachedPdfRef.current.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const pdf = await generatePdfDocument();
        const blob = pdf.output('blob');
        const file = new File([blob], fileName, { type: 'application/pdf' });
        cachedPdfRef.current = { receiptNo: receipt.receiptNo, file, blob };
        setPdfReadyForReceipt(receipt.receiptNo);
        pdf.save(fileName);
      }
      setShareNotice({
        type: 'success',
        text: `PDF ফাইল (${fileName}) ডাউনলোড হয়েছে। এখন WhatsApp চ্যাটে সরাসরি ফাইলটি সংযুক্ত করে পাঠাতে পারবেন।`,
      });
    } catch (err) {
      console.error('PDF export error:', err);
      window.print();
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleSendSmsDirect = () => {
    const localPhone = formatLocalPhone(targetMobile || receipt.tenantPhone).replace(/\D/g, '');
    const smsText = buildInvoiceText();
    const target = localPhone.startsWith('0') ? `+88${localPhone}` : localPhone;
    window.location.href = `sms:${target}?body=${encodeURIComponent(smsText)}`;
  };

  const handleOpenWhatsAppForTarget = async (targetSpecific: boolean) => {
    if (!receiptCardRef.current || sharingPdf) return;
    setShareNotice(null);
    setSharePendingRetry(false);
    const fileName = `Sayedi-Tower-Invoice-${receipt.receiptNo}.pdf`;

    let pdfFile: File | null =
      cachedPdfRef.current?.receiptNo === receipt.receiptNo ? cachedPdfRef.current.file : null;

    if (!pdfFile) {
      setSharingPdf(true);
      try {
        const pdf = await generatePdfDocument();
        const pdfBlob = pdf.output('blob');
        pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
        cachedPdfRef.current = { receiptNo: receipt.receiptNo, file: pdfFile, blob: pdfBlob };
        setPdfReadyForReceipt(receipt.receiptNo);
      } catch (err) {
        console.error('PDF build error:', err);
        setShareNotice({
          type: 'warning',
          text: 'PDF তৈরি করা যায়নি। নিচের "PDF" বা "প্রিন্ট" ব্যবহার করুন।',
        });
        setSharingPdf(false);
        return;
      }
      setSharingPdf(false);
    }

    const rawPhone = formatLocalPhone(targetMobile || receipt.tenantPhone);
    const waPhone = targetSpecific ? normalizeWhatsAppPhone(rawPhone) : '';

    // Save/download PDF locally on desktop OR share real PDF file via mobile Share Sheet
    const canShareFiles =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.canShare) &&
      navigator.canShare({ files: [pdfFile] });

    if (!targetSpecific && canShareFiles) {
      try {
        await navigator.share({
          title: `সাঈদী টাওয়ার ইনভয়েস (${receipt.receiptNo})`,
          text: buildInvoiceText(),
          files: [pdfFile],
        });
        setShareNotice({
          type: 'success',
          text: 'WhatsApp-এ আপনার পছন্দের যেকোনো নম্বরে PDF পাঠানো হয়েছে।',
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (err?.name === 'NotAllowedError') {
          setSharePendingRetry(true);
          setShareNotice({
            type: 'info',
            text: 'PDF প্রস্তুত হয়েছে! সরাসরি শেয়ার করতে আবার বাটনে ট্যাপ করুন।',
          });
          return;
        }
      }
    }

    const dlUrl = URL.createObjectURL(pdfFile);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);

    const introMsg = encodeURIComponent(buildInvoiceText());

    // When a specific phone number is provided, ALWAYS take the user directly to that WhatsApp chat!
    if (targetSpecific && waPhone) {
      const waUrl = `https://api.whatsapp.com/send?phone=${waPhone}&text=${introMsg}`;
      const opened = window.open(waUrl, '_blank', 'noopener,noreferrer');
      if (!opened) {
        window.location.href = waUrl;
      }
      setShareNotice({
        type: 'info',
        text: `${rawPhone} নম্বরের WhatsApp খোলা হয়েছে এবং PDF (${fileName}) ডাউনলোড হয়েছে। যদি এই নম্বরে WhatsApp না থাকে, নিচের "অন্য নম্বরে পাঠান" বাটনে ট্যাপ করুন।`,
      });
      return;
    }

    // Fallback contact chooser (no phone= lock) so admin can send to anyone they want
    const waUrl = `https://api.whatsapp.com/send?text=${introMsg}`;
    const opened = window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (!opened) {
      window.location.href = waUrl;
    }
    setShareNotice({
      type: 'info',
      text: `PDF (${fileName}) ডাউনলোড হয়েছে এবং WhatsApp কন্টাক্ট তালিকা খোলা হয়েছে — আপনার পছন্দের যেকোনো ব্যক্তিকে পাঠিয়ে দিন।`,
    });
  };

  const handleSharePdfNative = () => handleOpenWhatsAppForTarget(true);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildInvoiceText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      alert('কপি করা সম্ভব হয়নি');
    }
  };

  const statusBadge =
    balanceDueVal === 0 && paidVal > 0
      ? {
          textBn: 'সম্পূর্ণ পরিশোধিত',
          textEn: 'PAID IN FULL',
          cls: 'bg-emerald-50 text-emerald-800 border-emerald-300',
        }
      : balanceDueVal > 0 && paidVal > 0
      ? {
          textBn: 'আংশিক পরিশোধ',
          textEn: 'PARTIAL PAYMENT',
          cls: 'bg-amber-50 text-amber-800 border-amber-300',
        }
      : {
          textBn: 'বকেয়া রয়েছে',
          textEn: 'DUE',
          cls: 'bg-rose-50 text-rose-800 border-rose-300',
        };

  return (
    <div
      className={
        isStandalone
          ? 'min-h-screen bg-slate-100 py-3 px-2 sm:py-8 sm:px-4 flex items-start justify-center print:p-0 print:bg-white safe-pb'
          : 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 p-0 sm:p-4 overflow-y-auto backdrop-blur-sm print:p-0 print:bg-white print:static print:overflow-visible'
      }
    >
      {/* Print isolation style */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          body {
            background: white !important;
          }
          body > * {
            visibility: hidden !important;
          }
          #receipt-print-modal, #receipt-print-modal * {
            visibility: visible !important;
          }
          #receipt-print-modal {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        id="receipt-print-modal"
        className={`relative bg-white text-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl max-w-3xl w-full p-3.5 sm:p-6 border border-slate-200 overscroll-contain ${
          isStandalone ? '' : 'max-h-[94dvh] sm:max-h-[95vh] overflow-y-auto sm:my-auto safe-pb'
        } print:max-h-none print:overflow-visible print:border-none print:shadow-none print:p-0 print:m-0`}
      >
        {/* Top Action Toolbar (No Print) */}
        <div className="space-y-3 pb-4 border-b border-slate-200 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-slate-900 font-black text-xs sm:text-sm min-w-0">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
              <span className="truncate">অফিসিয়াল ভাড়া ইনভয়েস ({receipt.receiptNo})</span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto justify-end">
              <button
                onClick={handlePrint}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B1528] hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs min-h-[40px]"
              >
                <Printer className="w-3.5 h-3.5 text-amber-300" />
                <span>প্রিন্ট</span>
              </button>

              <button
                onClick={handleDownload}
                disabled={downloadingPdf}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloadingPdf ? 'তৈরি হচ্ছে...' : 'PDF'}</span>
              </button>

              <button
                onClick={handleSharePdfNative}
                disabled={sharingPdf}
                className="flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-900 hover:bg-blue-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs min-h-[40px]"
                title="মোবাইলে সরাসরি PDF ফাইল শেয়ার করুন"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-300" />
                <span>{sharingPdf ? 'অপেক্ষা...' : 'শেয়ার'}</span>
              </button>

              <button
                onClick={onClose}
                className="px-3 py-2 text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition cursor-pointer min-h-[40px] inline-flex items-center gap-1.5 text-xs font-bold shrink-0"
                aria-label={isStandalone ? 'হোমপেজ' : 'ফিরে যান'}
                title={isStandalone ? 'হোমপেজ' : 'ফিরে যান'}
              >
                {isStandalone ? (
                  <>
                    <Home className="w-4 h-4 text-blue-900" />
                    <span>হোম</span>
                  </>
                ) : (
                  <>
                    <ArrowLeft className="w-4 h-4 text-blue-900" />
                    <span>ফিরে যান</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Direct PDF WhatsApp Share Bar */}
          {!isStandalone && (
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3 space-y-2.5">
              {/* Primary Action Row: Mobile Input + Direct PDF via WhatsApp */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Send className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-[11px] font-bold text-emerald-950 shrink-0">
                    মোবাইল:
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={targetMobile}
                    onChange={(e) => setTargetMobile(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="px-2.5 py-2 bg-white border border-emerald-300 rounded-lg text-xs font-mono font-bold text-slate-900 flex-1 min-w-0 sm:w-44 focus:outline-none focus:ring-2 focus:ring-emerald-600 min-h-[40px]"
                  />
                </div>

                <div className="flex flex-col xs:flex-row gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleSharePdfNative}
                    disabled={sharingPdf}
                    className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2 bg-[#25D366] hover:bg-[#1ebe5b] disabled:opacity-60 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-xs min-h-[42px]"
                    title="নির্দিষ্ট নম্বরে সরাসরি PDF ফাইল WhatsApp-এ পাঠান"
                  >
                    <WhatsAppIcon className="w-4 h-4 text-white shrink-0" />
                    <span>
                      {sharingPdf
                        ? 'PDF তৈরি হচ্ছে...'
                        : sharePendingRetry
                        ? 'প্রস্তুত PDF এখন শেয়ার করুন'
                        : 'WhatsApp-এ সরাসরি PDF পাঠান'}
                    </span>
                  </button>

                  {normalizeWhatsAppPhone(targetMobile || receipt.tenantPhone) && (
                    <button
                      type="button"
                      onClick={() => handleOpenWhatsAppForTarget(false)}
                      disabled={sharingPdf}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 rounded-xl text-xs font-bold transition cursor-pointer min-h-[42px] shrink-0"
                      title="নম্বরে WhatsApp না থাকলে অন্য যেকোনো ব্যক্তিকে পাঠান"
                    >
                      <Users className="w-3.5 h-3.5 text-emerald-700" />
                      <span>অন্য নম্বরে পাঠান</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Secondary Row: SMS, Copy, PDF Ready Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-emerald-200/70">
                <span className="text-emerald-900 font-semibold">
                  {isPdfPreGenerated
                    ? '✓ PDF ফাইল শেয়ারের জন্য প্রস্তুত'
                    : 'PDF ফাইল প্রস্তুত হচ্ছে...'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSendSmsDirect}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-[11px] font-bold transition cursor-pointer min-h-[34px]"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>SMS</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-[11px] font-bold transition cursor-pointer min-h-[34px]"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700">কপি হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>টেক্সট কপি</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Feedback Banner */}
              {shareNotice && (
                <div
                  className={`p-2.5 rounded-xl text-[11px] font-bold border space-y-2 ${
                    shareNotice.type === 'success'
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                      : shareNotice.type === 'warning'
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-blue-50 border-blue-200 text-blue-950'
                  }`}
                >
                  <p>{shareNotice.text}</p>
                  {normalizeWhatsAppPhone(targetMobile || receipt.tenantPhone) && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const waPhone = normalizeWhatsAppPhone(targetMobile || receipt.tenantPhone);
                          const intro = encodeURIComponent(buildInvoiceText());
                          window.open(
                            `https://api.whatsapp.com/send?phone=${waPhone}&text=${intro}`,
                            '_blank',
                            'noopener,noreferrer'
                          );
                        }}
                        className="px-2.5 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 min-h-[34px]"
                      >
                        <WhatsAppIcon className="w-3 h-3 text-white" />
                        <span>নির্দিষ্ট নম্বরে চ্যাট ({formatLocalPhone(targetMobile || receipt.tenantPhone)})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenWhatsAppForTarget(false)}
                        className="px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 min-h-[34px]"
                      >
                        <Users className="w-3 h-3 text-blue-900" />
                        <span>WhatsApp না থাকলে অন্য কাউকে পাঠান</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================================================================ */}
        {/* EXECUTIVE PRINTABLE INVOICE CARD                                 */}
        {/* ================================================================ */}
        <div
          ref={receiptCardRef}
          className="receipt-card mt-4 rounded-2xl border border-slate-300 bg-white overflow-hidden shadow-xs relative"
        >
          {/* Executive Dark Navy + Gold Accent Header */}
          <div className="bg-gradient-to-r from-[#0B1528] via-[#142547] to-[#1E3A8A] text-white p-4 sm:p-6 border-b-4 border-amber-400 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-white/10 border border-amber-300/40 flex items-center justify-center shrink-0">
                  <Building2 className="w-6 h-6 sm:w-7 sm:h-7 text-amber-300" />
                </div>
                <div>
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-tight">
                    {receipt.building?.nameBn || 'সাঈদী টাওয়ার'}
                  </h2>
                  <p className="text-[11px] sm:text-xs font-bold text-amber-300 tracking-wide uppercase">
                    {receipt.building?.nameEn || 'Sayedi Tower'} • লোহাগাড়া, চট্টগ্রাম
                  </p>
                  <p className="text-[10px] sm:text-[11px] text-blue-100/90 mt-0.5">
                    {receipt.building?.addressBn}
                  </p>
                </div>
              </div>

              <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between gap-1.5">
                <span className="px-3 py-1 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] sm:text-[11px] uppercase tracking-wider shadow-xs">
                  RENT INVOICE &amp; RECEIPT
                </span>
                <div className="text-[11px] text-blue-100 flex items-center gap-2 font-mono">
                  <Phone className="w-3 h-3 text-amber-300 shrink-0" />
                  <span>{receipt.building?.phoneOwner || '01815826053'}</span>
                  {receipt.building?.phoneSecondary && (
                    <span>• {receipt.building.phoneSecondary}</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 relative">
            {/* Watermark */}
            <div className="absolute inset-0 flex items-center justify-center opacity-[0.025] pointer-events-none select-none overflow-hidden">
              <span className="text-5xl sm:text-7xl font-black text-slate-900 uppercase tracking-widest -rotate-12">
                SAYEDI TOWER
              </span>
            </div>

            {/* Bill To & Invoice Metadata Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 relative z-10">
              {/* Bill To Card */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-blue-900">
                    প্রাপক (BILL TO)
                  </span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${statusBadge.cls}`}>
                    {statusBadge.textBn}
                  </span>
                </div>
                <p className="text-sm sm:text-base font-black text-slate-950">
                  {receipt.tenantNameBn || 'সম্মানিত বাসিন্দা'}
                </p>
                <div className="text-xs text-slate-700 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">ইউনিট:</span>
                    <strong className="text-slate-900">
                      {unitDisplay} ({receipt.floorBn || receipt.floorEn})
                    </strong>
                  </div>
                  {receipt.tenantPhone && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">মোবাইল:</span>
                      <strong className="font-mono text-slate-900">{receipt.tenantPhone}</strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Invoice Info Card */}
              <div className="p-3.5 rounded-2xl bg-blue-50/50 border border-blue-200/80 space-y-1.5 text-xs">
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-900 block">
                  ইনভয়েস বিবরণ (INVOICE DETAILS)
                </span>
                <div className="flex justify-between items-center py-0.5 border-b border-blue-100">
                  <span className="text-slate-600">রসিদ / ইনভয়েস নং:</span>
                  <strong className="font-mono font-black text-blue-950">{receipt.receiptNo}</strong>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-blue-100">
                  <span className="text-slate-600">ভাড়ার মাস (Period):</span>
                  <strong className="font-black text-slate-900 bg-blue-100 px-2 py-0.5 rounded">
                    {displayMonth}
                  </strong>
                </div>
                <div className="flex justify-between items-center py-0.5 border-b border-blue-100">
                  <span className="text-slate-600">ইস্যু / পরিশোধের তারিখ:</span>
                  <strong className="text-slate-900">{displayDate}</strong>
                </div>
                <div className="flex justify-between items-center pt-0.5">
                  <span className="text-slate-600">পেমেন্ট মাধ্যম:</span>
                  <strong className="uppercase font-bold text-slate-900">
                    {receipt.method || 'CASH'}
                    {receipt.referenceNo ? ` (${receipt.referenceNo})` : ''}
                  </strong>
                </div>
              </div>
            </div>

            {/* Itemized Charges Table */}
            <div className="rounded-2xl border border-slate-200 overflow-hidden relative z-10">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#0B1528] text-white font-bold">
                    <th className="py-2.5 px-3.5 w-12">ক্রমিক</th>
                    <th className="py-2.5 px-3.5">খাতের বিবরণ (Charge Description)</th>
                    <th className="py-2.5 px-3.5 text-right">পরিমাণ (BDT)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-800">
                  {lineItems.map((item, idx) => (
                    <tr
                      key={`${item.titleEn}-${idx}`}
                      className={
                        item.tone === 'red'
                          ? 'bg-red-50/60'
                          : item.tone === 'amber'
                          ? 'bg-amber-50/50'
                          : item.tone === 'cyan'
                          ? 'bg-cyan-50/40'
                          : item.tone === 'indigo'
                          ? 'bg-indigo-50/40'
                          : 'bg-white'
                      }
                    >
                      <td className="py-2.5 px-3.5 font-mono font-bold text-slate-500">
                        {toBanglaDigits(String(idx + 1).padStart(2, '0'))}
                      </td>
                      <td className="py-2.5 px-3.5">
                        <span className="font-bold text-slate-900 block">{item.titleBn}</span>
                        <span className="text-[10px] text-slate-500">{item.titleEn}</span>
                      </td>
                      <td
                        className={`py-2.5 px-3.5 text-right font-mono font-black text-sm ${
                          item.tone === 'red' ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {formatMoney(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Bottom Summary Split: In Words + Financial Totals */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch relative z-10">
              <div className="sm:col-span-7 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between text-xs space-y-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                    পরিশোধিত টাকা কথায় (Paid Amount in Words):
                  </span>
                  <p className="font-black text-slate-900 text-xs sm:text-sm leading-snug">
                    {receipt.amountInWordsBn}
                  </p>
                </div>
                {receipt.notes && (
                  <div className="pt-2 border-t border-slate-200 text-slate-600">
                    <span className="font-bold text-slate-700">নোট: </span>
                    <span>{receipt.notes}</span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-5 rounded-2xl border-2 border-[#0B1528] bg-slate-50/70 p-3.5 flex flex-col justify-center text-xs">
                <div className="flex justify-between items-center text-slate-700">
                  <span className="font-bold">সর্বমোট বিল (Total):</span>
                  <strong className="font-mono font-black text-slate-950 text-base">
                    {formatMoney(totalPayableVal)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Dual Signatures */}
            <div className="pt-4 mt-2 border-t border-dashed border-slate-300 flex justify-between items-start gap-4 text-xs relative z-10">
              <div className="text-center">
                <div className="h-12 sm:h-14"></div>
                <div className="w-28 sm:w-44 border-b border-slate-400 mb-1.5 mx-auto"></div>
                <span className="text-slate-700 font-bold block">ভাড়াটিয়ার স্বাক্ষর</span>
                <span className="text-[10px] text-slate-400 block">Tenant Signature</span>
              </div>

              <div className="text-center">
                <div className="h-12 sm:h-14 flex items-end justify-center mb-0.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/manager-signature.png"
                    alt="মালিক / ম্যানেজার স্বাক্ষর"
                    loading="eager"
                    decoding="sync"
                    className="max-h-12 sm:max-h-14 w-auto object-contain select-none pointer-events-none"
                  />
                </div>
                <div className="w-32 sm:w-44 border-b-2 border-slate-800 mb-1.5 mx-auto"></div>
                <span className="font-black text-slate-900 block">মালিক / ম্যানেজার স্বাক্ষর</span>
                <span className="text-[10px] text-slate-700 font-bold block">
                  ইস্যু তারিখ: {displayTextDate}
                </span>
                <span className="text-[10px] text-slate-500 font-semibold block">
                  সাঈদী টাওয়ার, লোহাগাড়া
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
