import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession();
    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.payment.findUnique({
      where: { id },
      include: { flat: true },
    });

    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি' }, { status: 404 });
    }

    const {
      month,
      day,
      monthName,
      year,
      baseRent,
      liftFee,
      currentBill,
      parkingCharge,
      extraCharge,
      extraChargeLabel,
      previousDue,
      paidAmount,
      method,
      referenceNo,
      adminNote,
    } = body;

    if (paidAmount === undefined || paidAmount === null || isNaN(Number(paidAmount)) || Number(paidAmount) < 0) {
      return NextResponse.json({ error: 'পরিশোধিত টাকার পরিমাণ দেওয়া বাধ্যতামূলক' }, { status: 400 });
    }

    const paidNum = Number(paidAmount);
    const baseNum = Number(baseRent ?? existing.baseRent ?? existing.flat.baseRent);
    const liftNum = Number(liftFee ?? existing.liftFee ?? existing.flat.liftFee);
    const currentNum = Number(currentBill ?? existing.currentBill ?? 0);
    const parkingNum = Number(parkingCharge ?? existing.parkingCharge ?? 0);
    const extraNum = Number(extraCharge ?? existing.extraCharge ?? 0);
    const prevDueNum = Number(previousDue ?? existing.previousDue ?? 0);
    const totalPayable = baseNum + liftNum + currentNum + parkingNum + extraNum + prevDueNum;
    const remainingAmount = Math.max(0, totalPayable - paidNum);

    const hasDate = Boolean(day && Number(day) >= 1 && Number(day) <= 31);
    const targetMonth = month || existing.month;
    const targetYear = Number(year || targetMonth.split('-')[0] || new Date().getFullYear());
    const finalMonthName = monthName || existing.billingPeriod?.split(' ')[0] || '';
    const billingPeriod = finalMonthName ? `${finalMonthName} ${targetYear}` : (existing.billingPeriod || targetMonth);
    const formattedDate = hasDate
      ? `${day} ${finalMonthName || targetMonth} ${targetYear}`
      : `${billingPeriod} (তারিখ উল্লেখ নেই)`;

    let oldNotes: any = {};
    if (existing.notes) {
      try {
        oldNotes = JSON.parse(existing.notes);
      } catch {
        oldNotes = { adminNote: existing.notes };
      }
    }

    const issueMonthDisplay = oldNotes.issueMonthName || finalMonthName || targetMonth;
    const issueYearDisplay = oldNotes.issueYear || targetYear;
    const preservedFormattedDate =
      hasDate && oldNotes.issueMonthName
        ? `${day} ${issueMonthDisplay} ${issueYearDisplay}`
        : hasDate && oldNotes.formattedDate && Number(oldNotes.day) === Number(day)
        ? oldNotes.formattedDate
        : formattedDate;

    const updatedMeta = {
      ...oldNotes,
      isCustomReport: true,
      flatCode: existing.flat.code,
      day: hasDate ? Number(day) : null,
      hasDate,
      monthName: finalMonthName || oldNotes.monthName || '',
      year: targetYear,
      formattedDate: preservedFormattedDate,
      billingPeriod,
      billingPeriodShifted: true,
      baseRent: baseNum,
      liftFee: liftNum,
      currentBill: currentNum,
      parkingCharge: parkingNum,
      extraCharge: extraNum,
      extraChargeLabel: extraChargeLabel ?? existing.extraChargeLabel ?? 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
      previousDue: prevDueNum,
      totalPayable,
      paidAmount: paidNum,
      balanceDue: remainingAmount,
      paymentMethod: method || existing.method,
      referenceNo: referenceNo !== undefined ? referenceNo : existing.referenceNo,
      adminNote: adminNote !== undefined ? adminNote : oldNotes.adminNote || '',
    };

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        month: targetMonth,
        amount: paidNum,
        method: method || existing.method,
        referenceNo: referenceNo !== undefined ? referenceNo || null : existing.referenceNo,
        baseRent: baseNum,
        liftFee: liftNum,
        currentBill: currentNum,
        parkingCharge: parkingNum,
        extraCharge: extraNum,
        extraChargeLabel: updatedMeta.extraChargeLabel,
        previousDue: prevDueNum,
        totalPayable,
        remainingAmount,
        hasDate,
        billingPeriod,
        notes: JSON.stringify(updatedMeta),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'UPDATE_PAYMENT_ENTRY',
        entity: 'PAYMENT',
        entityId: id,
        details: JSON.stringify({
          receiptNo: existing.receiptNo,
          flatCode: existing.flat.code,
          paidAmount: paidNum,
          remainingAmount,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message: 'ভাড়ার এন্ট্রি সফলভাবে হালনাগাদ করা হয়েছে।',
      payment: updated,
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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

    const existing = await prisma.payment.findUnique({
      where: { id },
      include: { flat: true },
    });

    if (!existing || existing.isDeleted) {
      return NextResponse.json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি' }, { status: 404 });
    }

    await prisma.payment.update({
      where: { id },
      data: { isDeleted: true },
    });

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'DELETE_PAYMENT_ENTRY',
        entity: 'PAYMENT',
        entityId: id,
        details: JSON.stringify({
          receiptNo: existing.receiptNo,
          flatCode: existing.flat.code,
          amount: existing.amount,
          month: existing.month,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message: `রসিদ নং ${existing.receiptNo} এর এন্ট্রি মুছে ফেলা হয়েছে।`,
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
