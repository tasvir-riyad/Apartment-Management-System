'use client';

import React from 'react';
import { Download, ExternalLink, FileText, ShieldCheck, File, ArrowLeft } from 'lucide-react';

export interface AdminDocItem {
  id: string;
  flatId?: string | null;
  tenantId?: string | null;
  type: string;
  fileUrl: string;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  reviewNote?: string | null;
  uploadedAt: string;
}

interface DocumentViewerModalProps {
  doc: AdminDocItem | null;
  unitLabel?: string;
  onClose: () => void;
}

export default function DocumentViewerModal({
  doc,
  unitLabel,
  onClose,
}: DocumentViewerModalProps) {
  if (!doc) return null;

  const mime = (doc.mimeType || '').toLowerCase();
  const nameLower = (doc.fileName || '').toLowerCase();
  const isSvg = mime.includes('svg') || nameLower.endsWith('.svg');
  const isImage =
    !isSvg &&
    (mime.startsWith('image/') ||
      /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(nameLower));
  const isPdf = mime === 'application/pdf' || nameLower.endsWith('.pdf');
  const viewUrl = `/api/documents/${doc.id}`;
  const downloadUrl = `/api/documents/${doc.id}?download=1`;

  const formatSize = (bytes?: number | null) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/80 p-0 sm:p-6 backdrop-blur-sm">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-4xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[92vh] overscroll-contain safe-pb">
        {/* Header */}
        <div className="bg-[#0B1528] text-white px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-2.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black text-[10px] uppercase">
                    Admin Only
                  </span>
                  {unitLabel && (
                    <span className="text-xs font-bold text-blue-200">{unitLabel}</span>
                  )}
                </div>
                <h3 className="text-sm sm:text-base font-bold truncate mt-0.5">
                  {doc.fileName}
                </h3>
                <p className="text-[11px] text-slate-300 truncate">
                  ধরন: {doc.type} {doc.sizeBytes ? `• ${formatSize(doc.sizeBytes)}` : ''}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="sm:hidden px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition cursor-pointer min-h-[40px] inline-flex items-center gap-1 shrink-0"
              aria-label="ফিরে যান"
            >
              <ArrowLeft className="w-4 h-4 text-amber-300" />
              <span>ফিরে যান</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 sm:flex-initial justify-center px-3 py-2 min-h-[40px] rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
              <span>নতুন ট্যাব</span>
            </a>
            <a
              href={downloadUrl}
              download={doc.fileName}
              className="flex-1 sm:flex-initial justify-center px-3 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ডাউনলোড</span>
            </a>
            <button
              onClick={onClose}
              className="hidden sm:inline-flex px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition cursor-pointer min-h-[40px] items-center gap-1.5"
              aria-label="ফিরে যান"
            >
              <ArrowLeft className="w-4 h-4 text-amber-300" />
              <span>ফিরে যান</span>
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-auto bg-slate-100 p-3 sm:p-4 flex items-center justify-center min-h-[260px]">
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={viewUrl}
              alt={doc.fileName}
              className="max-w-full max-h-[65dvh] sm:max-h-[70vh] object-contain rounded-xl shadow-md bg-white"
            />
          ) : isPdf ? (
            <div className="w-full space-y-2">
              <iframe
                src={viewUrl}
                title={doc.fileName}
                className="w-full h-[55dvh] sm:h-[70vh] rounded-xl border border-slate-300 bg-white"
              />
              <p className="sm:hidden text-[11px] text-center text-slate-500">
                মোবাইলে PDF পুরোটা না দেখা গেলে উপরের &ldquo;নতুন ট্যাব&rdquo; বা &ldquo;ডাউনলোড&rdquo; বাটনে ট্যাপ করুন।
              </p>
            </div>
          ) : (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm text-center max-w-md space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-900 flex items-center justify-center mx-auto border border-blue-200">
                {doc.mimeType?.includes('text') ? (
                  <FileText className="w-7 h-7" />
                ) : (
                  <File className="w-7 h-7" />
                )}
              </div>
              <div>
                <h4 className="font-black text-slate-900 text-base break-all">
                  {doc.fileName}
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  এই ফরম্যাটের ({doc.mimeType || 'Unknown format'}) ফাইল ব্রাউজারে সরাসরি প্রিভিউ করা না গেলে ডাউনলোড করে দেখুন।
                </p>
              </div>
              <a
                href={downloadUrl}
                download={doc.fileName}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs rounded-xl transition shadow-sm"
              >
                <Download className="w-4 h-4 text-amber-300" />
                <span>ফাইল ডাউনলোড করুন</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
