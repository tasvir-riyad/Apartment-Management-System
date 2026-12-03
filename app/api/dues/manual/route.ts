import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export async function POST(req: Request) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();
    const { flatId, action = 'SET', amount = 0, note } = body;

    if (!flatId) {
      return NextResponse.json({ error: 'Flat ID is required' }, { status: 400 });
    }

    const flat = await prisma.flat.findUnique({ where: { id: flatId } });
    if (!flat) {
      return NextResponse.json({ error: 'ফ্ল্যাট পাওয়া যায়নি' }, { status: 404 });
    }

    const numAmount = Math.max(0, Number(amount) || 0);
    let newManualDue = flat.manualDue;
    let newPendingAlert = flat.pendingDueAlert;
    let newPendingNote = flat.pendingDueNote;
    let message = '';

    if (action === 'SET') {
      newManualDue = numAmount;
      newPendingAlert = 0;
      newPendingNote = note !== undefined ? note : null;
      message = `বকেয়া ম্যানুয়ালি ৳${newManualDue.toLocaleString('en-IN')} নির্ধারণ করা হয়েছে।`;
    } else if (action === 'ADD') {
      newManualDue = Math.max(0, flat.manualDue + numAmount);
      newPendingAlert = 0;
      newPendingNote = null;
      message = `বকেয়াতে ৳${numAmount.toLocaleString('en-IN')} যোগ করা হয়েছে (মোট বকেয়া: ৳${newManualDue.toLocaleString('en-IN')})।`;
    } else if (action === 'SUBTRACT') {
      newManualDue = Math.max(0, flat.manualDue - numAmount);
      if (newManualDue === 0) {
        newPendingAlert = 0;
        newPendingNote = null;
      }
      message = `বকেয়া থেকে ৳${numAmount.toLocaleString('en-IN')} সমন্বয় করা হয়েছে (অবশিষ্ট বকেয়া: ৳${newManualDue.toLocaleString('en-IN')})।`;
    } else if (action === 'ACCEPT_ALERT') {
      const alertAmt = flat.pendingDueAlert || 0;
      newManualDue = Math.max(0, flat.manualDue + alertAmt);
      newPendingAlert = 0;
      newPendingNote = null;
      message = `সিস্টেমের অবশিষ্ট ৳${alertAmt.toLocaleString('en-IN')} বকেয়াতে যুক্ত করা হয়েছে।`;
    } else if (action === 'DISMISS_ALERT') {
      newPendingAlert = 0;
      newPendingNote = null;
      message = 'বকেয়া নোটিশটি নিষ্পত্তি করা হয়েছে।';
    } else {
      return NextResponse.json({ error: 'অকার্যকর অ্যাকশন' }, { status: 400 });
    }

    const updated = await prisma.flat.update({
      where: { id: flatId },
      data: {
        manualDue: newManualDue,
        pendingDueAlert: newPendingAlert,
        pendingDueNote: newPendingNote,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: `MANUAL_DUE_${action}`,
        entity: 'FLAT',
        entityId: flatId,
        details: JSON.stringify({
          flatCode: flat.code,
          previousManualDue: flat.manualDue,
          newManualDue,
          amount: numAmount,
          note,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({ success: true, message, flat: updated });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
