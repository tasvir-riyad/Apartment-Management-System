import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export async function POST(req: Request) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();
    const { flatId, applyToAll = false, mode, flatIds, label, amount, month, notes, category = 'SERVICE' } = body;

    const chargeAmount = Number(amount);
    if (isNaN(chargeAmount) || chargeAmount <= 0) {
      return NextResponse.json({ error: 'সঠিক টাকার পরিমাণ দিন' }, { status: 400 });
    }

    const chargeLabel = label?.trim() || 'অতিরিক্ত সার্ভিস চার্জ';
    const billingMonth = month || `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    const isAllMode = applyToAll || mode === 'ALL';
    const isSelectedMode = mode === 'SELECTED' && Array.isArray(flatIds) && flatIds.length > 0;

    if (isAllMode || isSelectedMode) {
      const targetFlats = await prisma.flat.findMany({
        where: isAllMode
          ? { type: { not: 'OWNER' } }
          : { id: { in: flatIds } },
        select: { id: true, code: true },
      });

      if (targetFlats.length === 0) {
        return NextResponse.json({ error: 'কোনো ফ্ল্যাট পাওয়া যায়নি' }, { status: 404 });
      }

      await prisma.extraCharge.createMany({
        data: targetFlats.map((f) => ({
          flatId: f.id,
          month: billingMonth,
          category,
          label: chargeLabel,
          amount: chargeAmount,
          notes: notes || null,
          status: 'UNPAID',
        })),
      });

      await prisma.auditLog.create({
        data: {
          actorId: session.userId,
          action: isAllMode ? 'BULK_EXTRA_CHARGE' : 'SELECTED_EXTRA_CHARGE',
          entity: 'EXTRA_CHARGE',
          details: JSON.stringify({
            label: chargeLabel,
            amount: chargeAmount,
            month: billingMonth,
            flatsCount: targetFlats.length,
            flatCodes: targetFlats.map((f) => f.code),
          }),
        },
      });

      invalidateBootstrapCache();
      return NextResponse.json({
        success: true,
        message: `${targetFlats.length} টি ইউনিটে ৳${chargeAmount.toLocaleString('en-IN')} অতিরিক্ত চার্জ যুক্ত করা হয়েছে।`,
      });
    } else {
      if (!flatId) {
        return NextResponse.json({ error: 'ফ্ল্যাট নির্বাচন করুন' }, { status: 400 });
      }

      const extra = await prisma.extraCharge.create({
        data: {
          flatId,
          month: billingMonth,
          category,
          label: chargeLabel,
          amount: chargeAmount,
          notes: notes || null,
          status: 'UNPAID',
        },
      });

      invalidateBootstrapCache();
      return NextResponse.json({
        success: true,
        message: `ফ্ল্যাটে ৳${chargeAmount} অতিরিক্ত চার্জ যুক্ত করা হয়েছে।`,
        extraCharge: extra,
      });
    }
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}
