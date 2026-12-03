import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export const dynamic = 'force-dynamic';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const DOCUMENT_METADATA_SELECT = {
  id: true,
  tenantId: true,
  flatId: true,
  type: true,
  fileUrl: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  reviewedBy: true,
  reviewNote: true,
  uploadedAt: true,
} as const;

export async function GET(req: Request) {
  try {
    await requireAdminSession();

    const { searchParams } = new URL(req.url);
    const flatId = searchParams.get('flatId');
    const tenantId = searchParams.get('tenantId');

    const where: any = {};
    if (flatId) where.flatId = flatId;
    if (tenantId) where.tenantId = tenantId;

    const documents = await prisma.document.findMany({
      where,
      orderBy: { uploadedAt: 'desc' },
      select: DOCUMENT_METADATA_SELECT,
    });

    return NextResponse.json({ success: true, documents });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireAdminSession();
    const formData = await req.formData();

    const file = formData.get('file');
    const flatId = (formData.get('flatId') as string | null)?.trim();
    const explicitTenantId = (formData.get('tenantId') as string | null)?.trim() || null;
    const docType = ((formData.get('type') as string | null) || 'OTHER').trim();
    const reviewNote = (formData.get('reviewNote') as string | null)?.trim() || null;

    if (!flatId) {
      return NextResponse.json({ error: 'ফ্ল্যাট নির্বাচন করা আবশ্যক' }, { status: 400 });
    }

    if (!file || !(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'অনুগ্রহ করে একটি বৈধ ফাইল নির্বাচন করুন' }, { status: 400 });
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: 'ফাইলের আকার সর্বোচ্চ ১৫ মেগাবাইট (15 MB) হতে পারবে' },
        { status: 400 }
      );
    }

    const flat = await prisma.flat.findUnique({
      where: { id: flatId },
      include: {
        tenants: {
          where: { isActive: true },
          orderBy: { moveInDate: 'desc' },
          take: 1,
        },
      },
    });

    if (!flat) {
      return NextResponse.json({ error: 'ফ্ল্যাট পাওয়া যায়নি' }, { status: 404 });
    }

    const resolvedTenantId = explicitTenantId || flat.tenants[0]?.id || null;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const safeFileName = file.name || `document-${Date.now()}`;
    const mimeType = file.type || 'application/octet-stream';

    // Create document record first, then set its protected admin-only fileUrl
    const created = await prisma.document.create({
      data: {
        flatId,
        tenantId: resolvedTenantId,
        type: docType,
        fileUrl: '',
        fileName: safeFileName,
        mimeType,
        sizeBytes: file.size,
        fileData: buffer,
        status: 'APPROVED',
        reviewedBy: session.username,
        reviewNote,
      },
      select: DOCUMENT_METADATA_SELECT,
    });

    const updated = await prisma.document.update({
      where: { id: created.id },
      data: { fileUrl: `/api/documents/${created.id}` },
      select: DOCUMENT_METADATA_SELECT,
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'UPLOAD_DOCUMENT',
        entity: 'DOCUMENT',
        entityId: updated.id,
        details: JSON.stringify({
          flatCode: flat.code,
          fileName: safeFileName,
          mimeType,
          sizeBytes: file.size,
          type: docType,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message: `${safeFileName} সফলভাবে নিরাপদভাবে সংরক্ষিত হয়েছে।`,
      document: updated,
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message || 'ফাইল আপলোড ব্যর্থ হয়েছে' }, { status: 500 });
  }
}
