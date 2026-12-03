import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Strictly Admin-only access to view or download tenant documents
    await requireAdminSession();

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'Document ID is required' }, { status: 400 });
    }

    const doc = await prisma.document.findUnique({
      where: { id },
    });

    if (!doc || !doc.fileData) {
      return NextResponse.json({ error: 'নথি পাওয়া যায়নি' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const forceDownload = searchParams.get('download') === '1';
    const rawMime = (doc.mimeType || 'application/octet-stream').toLowerCase();
    const lowerName = (doc.fileName || '').toLowerCase();
    const isActiveContentRisk =
      rawMime.includes('html') ||
      rawMime.includes('svg') ||
      rawMime.includes('javascript') ||
      /\.(html?|svg|xhtml|js)$/i.test(lowerName);

    const safeMime = isActiveContentRisk ? 'application/octet-stream' : doc.mimeType || 'application/octet-stream';
    const dispositionType = forceDownload || isActiveContentRisk ? 'attachment' : 'inline';
    const encodedName = encodeURIComponent(doc.fileName || 'document');

    return new NextResponse(new Uint8Array(doc.fileData), {
      status: 200,
      headers: {
        'Content-Type': safeMime,
        'Content-Length': String(doc.fileData.length),
        'Content-Disposition': `${dispositionType}; filename*=UTF-8''${encodedName}`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json(
        { error: 'অনুমতি নেই — শুধুমাত্র অ্যাডমিন এই নথি দেখতে পারবেন' },
        { status: 401 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;

    if (!id) {
      return NextResponse.json({ error: 'Document ID is required' }, { status: 400 });
    }

    const existing = await prisma.document.findUnique({
      where: { id },
      select: { id: true, fileName: true, flatId: true, type: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'নথি পাওয়া যায়নি' }, { status: 404 });
    }

    await prisma.document.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'DELETE_DOCUMENT',
        entity: 'DOCUMENT',
        entityId: id,
        details: JSON.stringify({
          fileName: existing.fileName,
          flatId: existing.flatId,
          type: existing.type,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message: `${existing.fileName} স্থায়ীভাবে মুছে ফেলা হয়েছে।`,
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
