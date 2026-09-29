'use client';

import React, { useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Printer, Download, X, CheckCircle2, Building2, Phone } from 'lucide-react';
import WhatsAppIcon from '@/components/WhatsAppIcon';
import { formatDateDhaka } from '@/lib/numbers';

export interface ReceiptData {
  receiptNo: string;
  flatCode: string;
  floorEn?: string;
  floorBn?: string;
  tenantNameBn?: string;
  tenantNameEn?: string;
  tenantPhone?: string;
  month?: string;
  paidOn?: string | Date;
  formattedDate?: string | null;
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
}

export default function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const { lang, formatMoney } = useLanguage();
  const receiptCardRef = useRef<HTMLDivElement>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);

  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = async () => {
    if (!receiptCardRef.current || downloadingPdf) return;
    setDownloadingPdf(true);

    try {
      const { toPng } = await import('html-to-image');
      const { jsPDF } = await import('jspdf');
      const element = receiptCardRef.current;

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

      const pdfWidth = pdf.internal.pageSize.getWidth();   // 210 mm
      const pdfHeight = pdf.internal.pageSize.getHeight(); // 297 mm

      const margin = 8; // 8mm margin
      const maxWidth = pdfWidth - margin * 2;   // 194 mm
      const maxHeight = pdfHeight - margin * 2; // 281 mm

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
      pdf.save(`Sayedi-Tower-Receipt-${receipt.receiptNo}.pdf`);
    } catch (err) {
      console.error('PDF export error:', err);
      window.print();
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Send PDF via WhatsApp directly without downloading
  const handleWhatsAppSendPdf = async () => {
    if (!receiptCardRef.current || sharingWhatsApp) return;
    setSharingWhatsApp(true);

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const receiptUrl = `${origin}/receipt/${receipt.receiptNo}`;

    // Clean phone number if present
    let targetPhone = '';
    if (receipt.tenantPhone) {
      const raw = receipt.tenantPhone.replace(/\D/g, '');
      if (raw.startsWith('880')) {
        targetPhone = raw;
      } else if (raw.startsWith('0')) {
        targetPhone = '88' + raw;
      } else if (raw.length === 10) {
        targetPhone = '880' + raw;
      }
    }

    try {
      const { toPng } = await import('html-to-image');
      const { jsPDF } = await import('jspdf');
      const element = receiptCardRef.current;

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

      const pdfBlob = pdf.output('blob');
      const fileName = `Sayedi-Tower-Receipt-${receipt.receiptNo}.pdf`;
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

      // If browser supports sharing files (Mobile devices, tablets, and supported desktops)
      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: `সাঈদী টাওয়ার মানি রিসিট (${receipt.receiptNo})`,
          text: `সাঈদী টাওয়ার — ফ্ল্যাট ${receipt.flatCode} এর অফিসিয়াল মানি রিসিট (রসিদ নং: ${receipt.receiptNo})\nঅনলাইন লিংক: ${receiptUrl}`,
          files: [pdfFile],
        });
        setSharingWhatsApp(false);
        return;
      }
    } catch (err) {
      console.log('Direct file share not supported or dismissed:', err);
    } finally {
      setSharingWhatsApp(false);
    }

    // Direct WhatsApp share fallback with full breakdown & instant view/download link
    const paidVal = receipt.paidAmount ?? receipt.amount ?? 0;
    const paidText = formatMoney(paidVal);
    const totalText = formatMoney(receipt.totalPayable || receipt.amount);
    const balanceDue = receipt.balanceDue ?? 0;
    const dueText = balanceDue > 0 ? formatMoney(balanceDue) : '০ (পরিশোধিত)';

    const message = `🏢 *সাঈদী টাওয়ার — অফিসিয়াল মানি রিসিট*
রসিদ নং: *${receipt.receiptNo}*
ভাড়ার মাস: *${displayMonth}*
ফ্ল্যাট: *${receipt.flatCode}* (${receipt.floorBn || receipt.floorEn || ''})
ভাড়াটিয়া: *${receipt.tenantNameBn || ''}*
--------------------------------
• সর্বমোট প্রদেয় বিল: ${totalText}
• পরিশোধিত টাকা: ${paidText}
${balanceDue > 0 ? `• অবশিষ্ট বকেয়া: ${dueText} ⚠️` : `• অবস্থা: সম্পূর্ণ পরিশোধিত ✅`}
--------------------------------
📄 *পিডিএফ দেখতে ও সরাসরি সংরক্ষণ করতে ক্লিক করুন:*
${receiptUrl}

সাঈদী টাওয়ার প্রশাসন, লোহাগাড়া, চট্টগ্রাম
জরুরি যোগাযোগ: ${receipt.building?.phoneOwner || '01815826053'}`;

    const encoded = encodeURIComponent(message);
    const waUrl = targetPhone
      ? `https://api.whatsapp.com/send?phone=${targetPhone}&text=${encoded}`
      : `https://api.whatsapp.com/send?text=${encoded}`;

    window.open(waUrl, '_blank');
  };

  // Date formatting
  const paidOnDate = receipt.paidOn || new Date();
  const displayDate = receipt.formattedDate || formatDateDhaka(paidOnDate, lang);
  const displayMonth = receipt.billingPeriod || receipt.month;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 overflow-y-auto backdrop-blur-sm print:p-0 print:bg-white print:static print:overflow-visible">
      {/* Print isolation style to guarantee 1 page when printing */}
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
        className="relative bg-white text-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl max-w-2xl w-full p-3 sm:p-6 md:p-8 border border-slate-200 max-h-[96vh] overflow-y-auto my-auto print:max-h-none print:overflow-visible print:border-none print:shadow-none print:p-0 print:m-0"
      >
        {/* Action Header (No Print) */}
        <div className="flex flex-col xs:flex-row items-start xs:items-center justify-between pb-3 sm:pb-4 border-b border-slate-200 no-print gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 text-emerald-700 font-bold text-xs sm:text-sm">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 text-emerald-600" />
            <span className="truncate">সাঈদী টাওয়ার — অফিসিয়াল মানি রিসিট</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 self-end xs:self-auto shrink-0 flex-wrap">
            {/* WhatsApp Send PDF Button */}
            <button
              onClick={handleWhatsAppSendPdf}
              disabled={sharingWhatsApp}
              className="flex items-center gap-1 px-2.5 sm:px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-xs min-h-[38px]"
              title="ডাউনলোড ছাড়া সরাসরি হোয়াটসঅ্যাপে PDF পাঠান (Send PDF via WhatsApp without downloading)"
            >
              <WhatsAppIcon className="w-4 h-4 text-white shrink-0" />
              <span>{sharingWhatsApp ? 'পাঠানো হচ্ছে...' : 'WhatsApp এ পাঠান'}</span>
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="flex items-center gap-1 px-2.5 sm:px-4 py-2 bg-blue-900 hover:bg-blue-800 text-white rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-sm min-h-[38px]"
              title="প্রিন্ট করুন (Print Receipt)"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>প্রিন্ট</span>
            </button>

            {/* Download PDF Button */}
            <button
              onClick={handleDownload}
              disabled={downloadingPdf}
              className="flex items-center gap-1 px-2.5 sm:px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer shadow-sm min-h-[38px]"
              title="রসিদ পিডিএফ ডাউনলোড করুন (Download PDF Receipt)"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{downloadingPdf ? 'পিডিএফ...' : 'পিডিএফ'}</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 sm:p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Card */}
        <div
          ref={receiptCardRef}
          className="receipt-card mt-3 sm:mt-4 p-3.5 sm:p-5 md:p-7 border-2 border-slate-900 rounded-2xl bg-white shadow-sm relative overflow-hidden"
        >
          {/* Subtle Security Watermark in Background */}
          <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none overflow-hidden">
            <span className="text-4xl sm:text-6xl md:text-7xl font-black text-slate-900 uppercase tracking-widest">
              SAYEDI TOWER
            </span>
          </div>

          {/* Header */}
          <div className="text-center pb-3 sm:pb-4 border-b-2 border-slate-900 relative z-10">
            <div className="flex items-center justify-center gap-2 mb-1">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#1E3A8A] text-white flex items-center justify-center shadow-xs shrink-0">
                <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
              </div>
              <h2 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-slate-900">
                {receipt.building?.nameBn || 'সাঈদী টাওয়ার'}
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs md:text-sm text-slate-700 font-bold tracking-wide">
              {receipt.building?.nameEn || 'Sayedi Tower'} • {receipt.building?.addressBn}
            </p>
            <div className="text-[11px] sm:text-xs text-slate-600 mt-1 flex items-center justify-center gap-2 sm:gap-3 flex-wrap font-medium">
              <span>যোগাযোগ:</span>
              {receipt.building?.phoneOwner && (
                <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900">
                  <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-blue-900" />
                  <span>{receipt.building.phoneOwner}</span>
                </span>
              )}
              {receipt.building?.phoneSecondary && (
                <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-900">
                  <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-blue-900" />
                  <span>{receipt.building.phoneSecondary}</span>
                </span>
              )}
            </div>
            <div className="inline-block mt-2.5 sm:mt-3 px-3 sm:px-4 py-1 bg-slate-900 text-white text-[10px] sm:text-xs font-black rounded-full tracking-wider sm:tracking-widest uppercase shadow-xs">
              ভাড়া আদায় মানি রিসিট (RENT MONEY RECEIPT)
            </div>
          </div>

          {/* Receipt Info Grid with Date, Month, Year & Tenant */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3.5 text-xs mt-3 sm:mt-4 py-2.5 sm:py-3 border-b border-dashed border-slate-300 relative z-10">
            <div className="bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-500 block text-[10px] sm:text-[11px]">রসিদ নম্বর (Receipt No):</span>
              <span className="font-mono font-black text-blue-950 text-xs sm:text-sm">{receipt.receiptNo}</span>
            </div>
            <div className="bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-500 block text-[10px] sm:text-[11px]">ইস্যুর তারিখ (Issue Date):</span>
              <span className="font-bold text-slate-900 text-xs sm:text-sm">{displayDate}</span>
            </div>
            <div className="bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-500 block text-[10px] sm:text-[11px]">ভাড়ার মাস ও বছর (Month & Year):</span>
              <span className="font-black text-blue-950 bg-blue-100/70 px-1.5 sm:px-2 py-0.5 rounded inline-block text-xs sm:text-sm">
                {displayMonth}
              </span>
            </div>
            <div className="bg-slate-50 p-2 sm:p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-500 block text-[10px] sm:text-[11px]">ফ্ল্যাট নম্বর ও তলা:</span>
              <span className="font-black text-slate-900 text-xs sm:text-sm">
                ফ্ল্যাট {receipt.flatCode} ({receipt.floorBn || receipt.floorEn})
              </span>
            </div>
            <div className="col-span-2 bg-blue-50/70 p-2 sm:p-2.5 rounded-xl border border-blue-200">
              <span className="text-blue-900 block text-[10px] sm:text-[11px] font-semibold">ভাড়াটিয়ার নাম (Tenant Name):</span>
              <span className="font-black text-slate-950 text-xs sm:text-sm">{receipt.tenantNameBn}</span>
              {receipt.tenantPhone && (
                <span className="text-[11px] sm:text-xs text-slate-600 font-mono ml-1.5">({receipt.tenantPhone})</span>
              )}
            </div>
          </div>

          {/* Itemized Bill Breakdown Table */}
          <div className="mt-4 overflow-x-auto relative z-10">
            <table className="w-full text-xs text-left border-collapse min-w-[280px]">
              <thead>
                <tr className="bg-slate-900 text-white font-bold">
                  <th className="py-2.5 px-3 rounded-l-lg">নং</th>
                  <th className="py-2.5 px-3">চার্জের বিবরণ (Item Description)</th>
                  <th className="py-2.5 px-3 text-right rounded-r-lg">টাকার পরিমাণ (Amount)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-800">
                <tr>
                  <td className="py-2.5 px-3 font-mono font-bold text-slate-500">০১</td>
                  <td className="py-2.5 px-3 font-semibold">মাসিক মূল ফ্ল্যাট ভাড়া (Monthly Base Rent)</td>
                  <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                    {formatMoney(receipt.baseRentPortion || 0)}
                  </td>
                </tr>

                {(receipt.liftPortion ?? 0) > 0 && (
                  <tr className="bg-amber-50/50">
                    <td className="py-2.5 px-3 font-mono font-bold text-amber-800">০২</td>
                    <td className="py-2.5 px-3 font-semibold text-amber-950">
                      মাসিক লিফট সার্ভিস চার্জ (Monthly Lift Fee)
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-amber-900">
                      {formatMoney(receipt.liftPortion ?? 0)}
                    </td>
                  </tr>
                )}

                {(receipt.extraCharge ?? 0) > 0 && (
                  <tr className="bg-blue-50/40">
                    <td className="py-2.5 px-3 font-mono font-bold text-blue-800">০৩</td>
                    <td className="py-2.5 px-3 font-semibold text-blue-950">
                      {receipt.extraChargeLabel || 'অতিরিক্ত / হিডেন সার্ভিস চার্জ'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-blue-950">
                      {formatMoney(receipt.extraCharge ?? 0)}
                    </td>
                  </tr>
                )}

                {(receipt.previousDue ?? 0) > 0 && (
                  <tr className="bg-red-50/50">
                    <td className="py-2.5 px-3 font-mono font-bold text-red-700">০৪</td>
                    <td className="py-2.5 px-3 font-semibold text-red-900">
                      পূর্বের বকেয়া (Previous Due — ম্যানুয়াল হিসাব)
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-red-700">
                      {formatMoney(receipt.previousDue ?? 0)}
                    </td>
                  </tr>
                )}

                {/* Subtotals & Payments */}
                <tr className="bg-slate-100 font-bold text-slate-900 border-t-2 border-slate-300">
                  <td colSpan={2} className="py-2.5 px-3 text-right">
                    সর্বমোট প্রদেয় বিল (Total Payable):
                  </td>
                  <td className="py-2.5 px-3 text-right font-black text-blue-950">
                    {formatMoney(receipt.totalPayable || receipt.amount)}
                  </td>
                </tr>

                {(receipt.balanceDue ?? 0) > 0 && (
                  <tr className="bg-red-50 font-bold text-red-900">
                    <td colSpan={2} className="py-2.5 px-3 text-right">
                      বর্তমান অবশিষ্ট বকেয়া (Remaining Due):
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-red-700">
                      {formatMoney(receipt.balanceDue ?? 0)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* In Words & Payment info */}
          <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs relative z-10">
            <div className="mb-1.5 flex items-start gap-1">
              <span className="text-slate-500 shrink-0 font-medium">কথায় (In Words):</span>
              <span className="font-black text-slate-900">{receipt.amountInWordsBn}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-600 pt-1 border-t border-slate-200">
              <span>
                পেমেন্ট মাধ্যম: <strong className="text-slate-900 uppercase font-bold">{receipt.method}</strong>
              </span>
              {receipt.referenceNo && (
                <span>
                  রেফারেন্স / TrxID: <strong className="text-slate-900 font-mono">{receipt.referenceNo}</strong>
                </span>
              )}
              {receipt.notes && (
                <span>
                  নোট: <span className="text-slate-700">{receipt.notes}</span>
                </span>
              )}
            </div>
          </div>

          {/* Dual Signatures */}
          <div className="mt-8 pt-6 border-t-2 border-slate-900 flex justify-between items-end text-xs relative z-10">
            <div className="text-center">
              <div className="w-36 sm:w-44 border-b border-slate-400 mb-1.5"></div>
              <span className="text-slate-600 font-bold">ভাড়াটিয়ার স্বাক্ষর</span>
              <span className="block text-[10px] text-slate-400">তারিখসহ</span>
            </div>

            <div className="text-center">
              <div className="w-36 sm:w-44 border-b border-slate-400 mb-1.5"></div>
              <span className="font-black text-slate-900">মালিক / ম্যানেজার স্বাক্ষর</span>
              <span className="block text-[10px] text-slate-500 font-medium">সাঈদী টাওয়ার, লোহাগাড়া</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
