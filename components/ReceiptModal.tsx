'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  Printer,
  Download,
  X,
  CheckCircle2,
  Building2,
  Phone,
  Send,
  Copy,
  Check,
  MessageSquare,
  Share2,
  Home,
  Users,
  Plus,
  Trash2,
  FileDown,
} from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import { formatDateDhaka, toBanglaDigits } from '@/lib/numbers';
import {
  formatLocalPhone,
  formatUnitLabel,
  normalizeWhatsAppPhone,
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

export interface ReceiptContactOption {
  id: string;
  label: string;
  name: string;
  phone: string;
}

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
  isStandalone?: boolean;
  contacts?: ReceiptContactOption[];
}

export default function ReceiptModal({
  receipt,
  onClose,
  isStandalone = false,
  contacts = [],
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
  const [showMultiSend, setShowMultiSend] = useState(false);
  const [newRecipientInput, setNewRecipientInput] = useState('');
  const [sentIdsState, setSentIdsState] = useState<{
    receiptNo: string;
    sent: Record<string, boolean>;
  } | null>(null);
  const [multiRecipientsState, setMultiRecipientsState] = useState<{
    receiptNo: string;
    items: { id: string; label: string; phone: string }[];
  } | null>(null);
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
    const { toPng } = await import('html-to-image');
    const { jsPDF } = await import('jspdf');
    const dataUrl = await toPng(element, {
      quality: 0.98,
      pixelRatio: 2,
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

  const defaultRecipients: { id: string; label: string; phone: string }[] = [];
  if (targetMobile.trim()) {
    const norm = normalizeWhatsAppPhone(targetMobile) || targetMobile.trim();
    defaultRecipients.push({
      id: `primary-${norm}`,
      label: receipt.tenantNameBn || unitDisplay || 'ভাড়াটিয়া',
      phone: targetMobile.trim(),
    });
  }

  const recipients =
    multiRecipientsState && multiRecipientsState.receiptNo === receipt.receiptNo
      ? multiRecipientsState.items
      : defaultRecipients;
  const setRecipients = (items: { id: string; label: string; phone: string }[]) =>
    setMultiRecipientsState({ receiptNo: receipt.receiptNo, items });

  const sentMap =
    sentIdsState && sentIdsState.receiptNo === receipt.receiptNo ? sentIdsState.sent : {};
  const markRecipientSent = (id: string) =>
    setSentIdsState({
      receiptNo: receipt.receiptNo,
      sent: { ...sentMap, [id]: true },
    });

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
  const displayMonth = receipt.billingPeriod || receipt.month || '';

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
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const receiptUrl = `${origin}/receipt/${receipt.receiptNo}`;
    const lines = [
      `🏢 *সাঈদী টাওয়ার — ভাড়া ইনভয়েস ও মানি রিসিট*`,
      `রসিদ নং: *${receipt.receiptNo}*`,
      `ইউনিট: *${unitDisplay}* (${receipt.floorBn || receipt.floorEn || ''})`,
      `ভাড়াটিয়া: *${receipt.tenantNameBn || 'সম্মানিত বাসিন্দা'}*`,
      `ভাড়ার মাস: *${displayMonth}*`,
      ...(receipt.hasDate !== false ? [`তারিখ: ${displayDate}`] : []),
      `--------------------------------`,
      `• মূল ভাড়া: ${formatMoney(baseRentVal)}`,
      ...(liftVal > 0 ? [`• লিফট চার্জ: ${formatMoney(liftVal)}`] : []),
      ...(currentBillVal > 0 ? [`• কারেন্ট বিল: ${formatMoney(currentBillVal)}`] : []),
      ...(parkingVal > 0 ? [`• পার্কিং চার্জ: ${formatMoney(parkingVal)}`] : []),
      ...(extraVal > 0 ? [`• ${receipt.extraChargeLabel || 'অতিরিক্ত চার্জ'}: ${formatMoney(extraVal)}`] : []),
      ...(prevDueVal > 0 ? [`• পূর্বের বকেয়া: ${formatMoney(prevDueVal)}`] : []),
      `--------------------------------`,
      `• সর্বমোট বিল: ${formatMoney(totalPayableVal)}`,
      `• পরিশোধিত টাকা: *${formatMoney(paidVal)}*`,
      balanceDueVal > 0
        ? `• অবশিষ্ট বকেয়া: *${formatMoney(balanceDueVal)}* ⚠️`
        : `• অবস্থা: সম্পূর্ণ পরিশোধিত ✅`,
      `--------------------------------`,
      `📄 *অনলাইন ইনভয়েস ও PDF ডাউনলোড লিংক:*`,
      receiptUrl,
      ``,
      `সাঈদী টাওয়ার প্রশাসন, লোহাগাড়া, চট্টগ্রাম`,
      `যোগাযোগ: ${receipt.building?.phoneOwner || '01815826053'}`,
    ];
    return lines.join('\n');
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

  const handleSendWhatsAppLinkToPhone = (phoneOverride?: string, recipientId?: string) => {
    const waPhone = normalizeWhatsAppPhone(phoneOverride || targetMobile || receipt.tenantPhone);
    const text = buildInvoiceText();
    const encoded = encodeURIComponent(text);
    const waUrl = waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;
    if (recipientId) markRecipientSent(recipientId);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSendSmsDirect = (phoneOverride?: string, recipientId?: string) => {
    const localPhone = formatLocalPhone(phoneOverride || targetMobile || receipt.tenantPhone).replace(/\D/g, '');
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const receiptUrl = `${origin}/receipt/${receipt.receiptNo}`;
    const smsText = `Sayedi Tower Invoice (${receipt.receiptNo}) | ${unitDisplay} | ${displayMonth} | Total: ৳${totalPayableVal}, Paid: ৳${paidVal}, Due: ৳${balanceDueVal}. View PDF: ${receiptUrl}`;
    const target = localPhone.startsWith('0') ? `+88${localPhone}` : localPhone;
    if (recipientId) markRecipientSent(recipientId);
    window.location.href = `sms:${target}?body=${encodeURIComponent(smsText)}`;
  };

  const handleSharePdfNative = async () => {
    if (!receiptCardRef.current || sharingPdf) return;
    setShareNotice(null);
    setSharePendingRetry(false);
    const fileName = `Sayedi-Tower-Invoice-${receipt.receiptNo}.pdf`;

    // Fast synchronous path if pre-rendered PDF is ready (preserves Android/iOS transient user activation)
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
          text: 'PDF তৈরি করা যায়নি। নিচের "PDF ডাউনলোড" বা "প্রিন্ট" ব্যবহার করুন।',
        });
        setSharingPdf(false);
        return;
      }
      setSharingPdf(false);
    }

    if (
      typeof navigator !== 'undefined' &&
      navigator.canShare &&
      navigator.canShare({ files: [pdfFile] })
    ) {
      try {
        await navigator.share({
          title: `সাঈদী টাওয়ার ইনভয়েস (${receipt.receiptNo})`,
          files: [pdfFile],
        });
        setShareNotice({
          type: 'success',
          text: 'PDF ফাইল শেয়ার খোলা হয়েছে! WhatsApp বেছে নিয়ে ১ জন বা একাধিক ব্যক্তিকে সরাসরি PDF পাঠাতে পারবেন।',
        });
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        if (err?.name === 'NotAllowedError') {
          setSharePendingRetry(true);
          setShareNotice({
            type: 'info',
            text: 'PDF প্রস্তুত হয়েছে! সরাসরি WhatsApp শেয়ার খুলতে নিচের "প্রস্তুত PDF এখন শেয়ার করুন" বাটনে একবার ট্যাপ করুন।',
          });
          return;
        }
      }
    }

    // Desktop / non-Web-Share-Files fallback: download actual PDF + open WhatsApp chat
    const dlUrl = URL.createObjectURL(pdfFile);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(dlUrl);

    const waPhone = normalizeWhatsAppPhone(targetMobile || receipt.tenantPhone);
    const introMsg = encodeURIComponent(
      `🏢 সাঈদী টাওয়ার — ${unitDisplay} (${displayMonth}) এর ভাড়ার ইনভয়েস PDF (${receipt.receiptNo}) সংযুক্ত করা হলো।`
    );
    const waUrl = waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${introMsg}`
      : `https://api.whatsapp.com/send?text=${introMsg}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    setShareNotice({
      type: 'info',
      text: `এই ব্রাউজারে সরাসরি ফাইল শেয়ার সাপোর্ট না থাকায় PDF (${fileName}) ডাউনলোড হয়েছে এবং WhatsApp খোলা হয়েছে — চ্যাটে PDF ফাইলটি Attach করে দিন।`,
    });
  };

  const handleDownloadAndOpenWhatsAppForRecipient = async (rec: {
    id: string;
    label: string;
    phone: string;
  }) => {
    const fileName = `Sayedi-Tower-Invoice-${receipt.receiptNo}.pdf`;
    // Download PDF once if not already cached/downloaded, or always offer clean file share/open
    if (
      typeof navigator !== 'undefined' &&
      cachedPdfRef.current?.receiptNo === receipt.receiptNo &&
      navigator.canShare &&
      navigator.canShare({ files: [cachedPdfRef.current.file] })
    ) {
      // On mobile we still open the specific person's WhatsApp chat when they pick individual recipient, after copying or saving PDF
    }
    const waPhone = normalizeWhatsAppPhone(rec.phone);
    const msg = encodeURIComponent(
      `🏢 সাঈদী টাওয়ার — ${unitDisplay} (${displayMonth}) এর ভাড়ার ইনভয়েস PDF (${receipt.receiptNo}) সংযুক্ত করা হলো।\nলিংক: ${typeof window !== 'undefined' ? window.location.origin : ''}/receipt/${receipt.receiptNo}`
    );
    markRecipientSent(rec.id);
    const waUrl = waPhone
      ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${msg}`
      : `https://api.whatsapp.com/send?text=${msg}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    setShareNotice({
      type: 'info',
      text: `${rec.label} (${rec.phone}) এর WhatsApp খোলা হয়েছে — ডাউনলোড করা ${fileName} ফাইলটি চ্যাটে Attach করুন অথবা মোবাইল থেকে "সরাসরি PDF শেয়ার" ব্যবহার করুন।`,
    });
  };

  const handleAddCustomRecipients = () => {
    const rawParts = newRecipientInput
      .split(/[,\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawParts.length === 0) return;

    const existingNorms = new Set(
      recipients.map((r) => normalizeWhatsAppPhone(r.phone) || r.phone.replace(/\D/g, ''))
    );
    const nextList = [...recipients];

    for (const part of rawParts) {
      const norm = normalizeWhatsAppPhone(part) || part.replace(/\D/g, '');
      if (norm.length < 10 || existingNorms.has(norm)) continue;
      existingNorms.add(norm);
      nextList.push({
        id: `custom-${norm}`,
        label: 'অতিরিক্ত প্রাপক',
        phone: formatLocalPhone(part) || part,
      });
    }
    setRecipients(nextList);
    setNewRecipientInput('');
  };

  const toggleContactRecipient = (contact: ReceiptContactOption) => {
    const norm = normalizeWhatsAppPhone(contact.phone) || contact.phone;
    const exists = recipients.some(
      (r) => (normalizeWhatsAppPhone(r.phone) || r.phone) === norm
    );
    if (exists) {
      setRecipients(
        recipients.filter((r) => (normalizeWhatsAppPhone(r.phone) || r.phone) !== norm)
      );
    } else {
      setRecipients([
        ...recipients,
        { id: `contact-${contact.id}-${norm}`, label: contact.label, phone: contact.phone },
      ]);
    }
  };

  const removeRecipient = (id: string) => {
    setRecipients(recipients.filter((r) => r.id !== id));
  };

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
                className="p-2 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 transition cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center border border-slate-200"
                aria-label="Close"
                title={isStandalone ? 'হোমপেজ' : 'বন্ধ করুন'}
              >
                {isStandalone ? <Home className="w-4 h-4" /> : <X className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Direct PDF WhatsApp Share & Multi-Recipient Bar */}
          {!isStandalone && (
            <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-3 space-y-2.5">
              {/* Primary Action Row: Direct PDF via WhatsApp + Multi-Person Toggle */}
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

                <div className="grid grid-cols-2 sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSharePdfNative}
                    disabled={sharingPdf}
                    className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#25D366] hover:bg-[#1ebe5b] disabled:opacity-60 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-xs min-h-[42px]"
                    title="সরাসরি PDF ফাইল WhatsApp-এ শেয়ার করুন (১ জন বা একাধিক জনকে)"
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

                  <button
                    type="button"
                    onClick={() => handleSendWhatsAppLinkToPhone()}
                    className="flex items-center justify-center gap-1 px-2.5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-xs min-h-[42px]"
                    title="রসিদ লিংকসহ সারাংশ মেসেজ WhatsApp-এ পাঠান"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 text-white shrink-0" />
                    <span>লিংক পাঠান</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMultiSend(!showMultiSend)}
                    className={`flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer min-h-[42px] ${
                      showMultiSend
                        ? 'bg-blue-900 text-white border-blue-950'
                        : 'bg-white hover:bg-blue-50 text-blue-950 border-blue-300'
                    }`}
                    title="একই PDF একাধিক নম্বরে পাঠান"
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>একাধিক জন ({toBanglaDigits(recipients.length)})</span>
                  </button>
                </div>
              </div>

              {/* Quick Secondary Row: SMS, Copy, PDF Ready Status */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-emerald-200/70">
                <span className="text-emerald-900 font-semibold">
                  {isPdfPreGenerated
                    ? '✓ PDF ফাইল শেয়ারের জন্য প্রস্তুত (মোবাইল WhatsApp-এ একসাথে একাধিক জনকে পাঠাতে পারবেন)'
                    : 'PDF ফাইল প্রস্তুত হচ্ছে...'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSendSmsDirect()}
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
                  className={`p-2.5 rounded-xl text-[11px] font-bold border ${
                    shareNotice.type === 'success'
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-950'
                      : shareNotice.type === 'warning'
                      ? 'bg-rose-50 border-rose-300 text-rose-900'
                      : 'bg-blue-50 border-blue-200 text-blue-950'
                  }`}
                >
                  {shareNotice.text}
                </div>
              )}

              {/* Multi-Recipient Picker & Individual Queue */}
              {showMultiSend && (
                <div className="bg-white border border-blue-200 rounded-2xl p-3 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-black text-slate-900 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-blue-900" />
                        <span>একই PDF একাধিক ব্যক্তিকে পাঠান ({toBanglaDigits(recipients.length)} জন)</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        ফোনে &ldquo;WhatsApp-এ সরাসরি PDF পাঠান&rdquo; ট্যাপ করলে WhatsApp থেকেই একসাথে একাধিক জন সিলেক্ট করতে পারবেন, অথবা নিচের তালিকা থেকে আলাদাভাবে প্রতিটি নম্বরে পাঠান।
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownload}
                      disabled={downloadingPdf}
                      className="px-3 py-2 min-h-[38px] bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <FileDown className="w-3.5 h-3.5 text-amber-300" />
                      <span>আগে PDF ডাউনলোড করুন</span>
                    </button>
                  </div>

                  {/* Add Custom Phone Number(s) */}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newRecipientInput}
                      onChange={(e) => setNewRecipientInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomRecipients();
                        }
                      }}
                      placeholder="নম্বর যোগ করুন (কমা দিয়ে একাধিক: 018..., 017...)"
                      className="flex-1 min-w-0 px-3 py-2 min-h-[40px] bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomRecipients}
                      className="px-3 py-2 min-h-[40px] bg-blue-900 hover:bg-blue-800 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>যোগ</span>
                    </button>
                  </div>

                  {/* Directory Contacts Quick Select */}
                  {contacts.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-600 block">
                        ভবনের তালিকা থেকে প্রাপক বাছাই করুন:
                      </span>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
                        {contacts.map((c) => {
                          const norm = normalizeWhatsAppPhone(c.phone) || c.phone;
                          const selected = recipients.some(
                            (r) => (normalizeWhatsAppPhone(r.phone) || r.phone) === norm
                          );
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleContactRecipient(c)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer inline-flex items-center gap-1 min-h-[34px] ${
                                selected
                                  ? 'bg-blue-900 text-white border-blue-950'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3 text-amber-300" />}
                              <span>{c.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Active Recipient Queue with Send Buttons */}
                  {recipients.length > 0 && (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {recipients.map((rec) => {
                        const isSent = Boolean(sentMap[rec.id]);
                        return (
                          <div
                            key={rec.id}
                            className={`p-2.5 flex flex-col xs:flex-row xs:items-center justify-between gap-2 ${
                              isSent ? 'bg-emerald-50/60' : 'bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-bold text-slate-900 block truncate">
                                {rec.label}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {rec.phone}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDownloadAndOpenWhatsAppForRecipient(rec)}
                                className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                                  isSent
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-[#25D366] hover:bg-[#1ebe5b] text-white'
                                }`}
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                                <span>{isSent ? '✓ পাঠানো হয়েছে' : 'WhatsApp পাঠান'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSendSmsDirect(rec.phone, rec.id)}
                                className="px-2.5 py-1.5 min-h-[36px] bg-blue-100 hover:bg-blue-200 text-blue-900 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                SMS
                              </button>
                              <button
                                type="button"
                                onClick={() => removeRecipient(rec.id)}
                                className="p-1.5 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                title="তালিকা থেকে সরান"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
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

              <div className="sm:col-span-5 rounded-2xl border-2 border-[#0B1528] bg-slate-50/70 p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center text-slate-700">
                  <span className="font-semibold">সর্বমোট বিল (Total):</span>
                  <strong className="font-mono font-black text-slate-950 text-sm">
                    {formatMoney(totalPayableVal)}
                  </strong>
                </div>
                <div className="flex justify-between items-center text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded-xl border border-emerald-200">
                  <span className="font-bold">পরিশোধিত (Paid):</span>
                  <strong className="font-mono font-black text-base text-emerald-700">
                    {formatMoney(paidVal)}
                  </strong>
                </div>
                <div
                  className={`flex justify-between items-center px-2.5 py-1.5 rounded-xl border ${
                    balanceDueVal > 0
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="font-bold">অবশিষ্ট বকেয়া (Due):</span>
                  <strong
                    className={`font-mono font-black text-sm ${
                      balanceDueVal > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {balanceDueVal > 0 ? formatMoney(balanceDueVal) : '৳০ (পরিশোধিত)'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Dual Signatures */}
            <div className="pt-7 mt-2 border-t border-dashed border-slate-300 flex justify-between items-end gap-4 text-xs relative z-10">
              <div className="text-center">
                <div className="w-28 sm:w-44 border-b border-slate-400 mb-1.5 mx-auto"></div>
                <span className="text-slate-700 font-bold block">ভাড়াটিয়ার স্বাক্ষর</span>
                <span className="text-[10px] text-slate-400">Tenant Signature</span>
              </div>

              <div className="text-center">
                <div className="w-28 sm:w-44 border-b-2 border-slate-800 mb-1.5 mx-auto"></div>
                <span className="font-black text-slate-900 block">মালিক / ম্যানেজার স্বাক্ষর</span>
                <span className="text-[10px] text-slate-500 font-semibold">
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
