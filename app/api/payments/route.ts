import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getCurrentSession, requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { recordPayment } from '@/lib/billing';
import { invalidateBootstrapCache } from '@/lib/cache';
import { BENGALI_MONTHS, EN_MONTHS_ABBR, formatUnitLabel } from '@/lib/units';

export async function GET(req: Request) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const flatCode = searchParams.get('flatCode');
    const flatId = searchParams.get('flatId');

    const where: any = { isDeleted: false };

    // If tenant, restrict strictly to their flat
    if (session.role === 'TENANT') {
      if (!session.flatId) {
        return NextResponse.json({ success: true, payments: [] });
      }
      where.flatId = session.flatId;
    } else {
      if (flatId) where.flatId = flatId;
      else if (flatCode) where.flat = { code: flatCode };
    }

    const payments = await prisma.payment.findMany({
      where,
      orderBy: [{ month: 'desc' }, { paidOn: 'desc' }],
      include: {
        flat: {
          include: {
            floor: true,
            leases: {
              where: { status: 'ACTIVE' },
              include: { tenant: true },
            },
          },
        },
        receivedByUser: {
          select: { username: true, email: true },
        },
      },
    });

    return NextResponse.json({ success: true, payments });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    // Tenant self-service claim flow (keep strictly locked to their own flat)
    if (session.role === 'TENANT') {
      const { month, amount, method, referenceNo, notes } = body;
      const numAmount = Number(amount);
      if (!session.flatId || !month || !Number.isFinite(numAmount) || numAmount <= 0) {
        return NextResponse.json({ error: 'Flat, month, and positive amount are required' }, { status: 400 });
      }
      const payment = await recordPayment({
        flatId: session.flatId,
        month,
        amount: numAmount,
        method: method || 'CASH',
        referenceNo,
        receivedByUserId: session.userId,
        notes,
      });
      invalidateBootstrapCache();
      return NextResponse.json({
        success: true,
        message: 'Payment recorded successfully',
        payment,
      });
    }

    // Admin Rent Details Entry flow (supports optional day, mandatory paidAmount, currentBill, parkingCharge, partial due alert)
    await requireAdminSession();

    const {
      flatId,
      month, // YYYY-MM
      day, // optional
      baseRent,
      liftFee,
      currentBill = 0,
      parkingCharge = 0,
      extraCharge = 0,
      extraChargeLabel = 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
      previousDue = 0,
      paidAmount,
      amount,
      method = 'CASH',
      referenceNo = '',
      notes = '',
      addRemainingToDue = true,
    } = body;

    const resolvedPaidRaw = paidAmount !== undefined ? paidAmount : amount;
    if (!flatId || !month || resolvedPaidRaw === undefined || resolvedPaidRaw === null || resolvedPaidRaw === '') {
      return NextResponse.json(
        { error: 'ইউনিট, ভাড়ার মাস এবং পরিশোধিত টাকার পরিমাণ বাধ্যতামূলক' },
        { status: 400 }
      );
    }

    const paidNum = Number(resolvedPaidRaw);
    if (isNaN(paidNum) || paidNum < 0) {
      return NextResponse.json({ error: 'সঠিক পরিশোধের পরিমাণ দিন' }, { status: 400 });
    }

    const flat = await prisma.flat.findUnique({
      where: { id: flatId },
      include: {
        floor: true,
        leases: {
          where: { status: 'ACTIVE', tenant: { isActive: true } },
          include: { tenant: true },
        },
      },
    });

    if (!flat) {
      return NextResponse.json({ error: 'ফ্ল্যাট পাওয়া যায়নি' }, { status: 404 });
    }

    const baseRentNum = Number(baseRent ?? flat.baseRent);
    const liftFeeNum = Number(liftFee ?? flat.liftFee);
    const currentBillNum = Number(currentBill ?? flat.currentBill ?? 0);
    const parkingChargeNum = Number(parkingCharge ?? flat.parkingCharge ?? 0);
    const extraChargeNum = Number(extraCharge ?? 0);
    const prevDueNum = Number(previousDue ?? 0);
    if (
      [baseRentNum, liftFeeNum, currentBillNum, parkingChargeNum, extraChargeNum, prevDueNum, paidNum].some(
        (n) => !Number.isFinite(n) || n < 0
      )
    ) {
      return NextResponse.json({ error: 'সকল টাকার পরিমাণ শূন্য বা ধনাত্মক সংখ্যা হতে হবে' }, { status: 400 });
    }
    const totalPayable = baseRentNum + liftFeeNum + currentBillNum + parkingChargeNum + extraChargeNum + prevDueNum;
    const remainingAmount = Math.max(0, totalPayable - paidNum);

    const [yStr, mStr] = month.split('-');
    const yearNum = parseInt(yStr, 10) || new Date().getFullYear();
    const mIdx = Math.max(0, Math.min(11, (parseInt(mStr, 10) || 1) - 1));
    const bnMonthName = BENGALI_MONTHS[mIdx];
    const enMonthAbbr = EN_MONTHS_ABBR[mIdx];

    const parsedDay = day !== undefined && day !== null && day !== '' ? parseInt(String(day), 10) : null;
    const hasDate = Boolean(parsedDay && parsedDay >= 1 && parsedDay <= 31);
    const billingPeriod = `${bnMonthName} ${yearNum}`;
    const formattedDate = hasDate ? `${parsedDay} ${bnMonthName} ${yearNum}` : `${billingPeriod} (তারিখ উল্লেখ নেই)`;

    let paidOnDate = new Date();
    if (hasDate && parsedDay) {
      const candidate = new Date(`${month}-${String(parsedDay).padStart(2, '0')}T12:00:00+06:00`);
      if (!isNaN(candidate.getTime())) paidOnDate = candidate;
    } else {
      const candidate = new Date(`${month}-01T12:00:00+06:00`);
      if (!isNaN(candidate.getTime())) paidOnDate = candidate;
    }

    const baseReceiptNo = `ST-${flat.code}-${enMonthAbbr}${hasDate ? parsedDay : 'M'}`;
    let receiptNo = baseReceiptNo;
    const existingReceipts = await prisma.payment.findMany({
      where: { receiptNo: { startsWith: baseReceiptNo } },
      select: { receiptNo: true },
    });
    if (existingReceipts.length > 0) {
      const existingSet = new Set(existingReceipts.map((p) => p.receiptNo));
      if (existingSet.has(baseReceiptNo)) {
        let suffix = 2;
        while (existingSet.has(`${baseReceiptNo}-${suffix}`)) suffix++;
        receiptNo = `${baseReceiptNo}-${suffix}`;
      }
    }

    const activeTenant = flat.leases[0]?.tenant;
    const receiptMeta = {
      isCustomReport: true,
      tenantName: activeTenant?.fullNameBn || 'সম্মানিত বাসিন্দা',
      tenantPhone: activeTenant?.phone || '',
      flatCode: flat.code,
      flatType: flat.type,
      unitLabel: formatUnitLabel(flat, 'bn'),
      floorBn: flat.floor.labelBn,
      floorEn: flat.floor.labelEn,
      day: hasDate ? parsedDay : null,
      hasDate,
      monthName: bnMonthName,
      year: yearNum,
      formattedDate,
      billingPeriod,
      billingPeriodShifted: true,
      baseRent: baseRentNum,
      liftFee: liftFeeNum,
      currentBill: currentBillNum,
      parkingCharge: parkingChargeNum,
      extraCharge: extraChargeNum,
      extraChargeLabel,
      previousDue: prevDueNum,
      totalPayable,
      paidAmount: paidNum,
      balanceDue: remainingAmount,
      paymentMethod: method,
      referenceNo: referenceNo || '',
      adminNote: notes || '',
    };

    const payment = await prisma.payment.create({
      data: {
        flatId,
        month,
        amount: paidNum,
        paidOn: paidOnDate,
        method,
        referenceNo: referenceNo || null,
        receiptNo,
        receivedByUserId: session.userId,
        baseRent: baseRentNum,
        liftFee: liftFeeNum,
        currentBill: currentBillNum,
        parkingCharge: parkingChargeNum,
        extraCharge: extraChargeNum,
        extraChargeLabel,
        previousDue: prevDueNum,
        totalPayable,
        remainingAmount,
        hasDate,
        billingPeriod,
        notes: JSON.stringify(receiptMeta),
        status: 'APPROVED',
      },
    });

    // Update flat manualDue & partial payment alert if partial or clearing previous due
    let updatedManualDue = flat.manualDue;
    let dueAlertMessage = '';

    if (remainingAmount > 0) {
      if (addRemainingToDue) {
        updatedManualDue = Math.max(0, flat.manualDue - prevDueNum) + remainingAmount;
        dueAlertMessage = `${billingPeriod} এর আংশিক পরিশোধ থেকে অবশিষ্ট ৳${remainingAmount.toLocaleString('en-IN')} বকেয়াতে যুক্ত হয়েছে।`;
        await prisma.flat.update({
          where: { id: flatId },
          data: {
            manualDue: updatedManualDue,
            pendingDueAlert: remainingAmount,
            pendingDueNote: dueAlertMessage,
          },
        });
      } else {
        dueAlertMessage = `${billingPeriod} এর আংশিক পরিশোধ থেকে অবশিষ্ট ৳${remainingAmount.toLocaleString('en-IN')} বকেয়া হিসেবে যোগ করার জন্য অপেক্ষমাণ।`;
        await prisma.flat.update({
          where: { id: flatId },
          data: {
            pendingDueAlert: remainingAmount,
            pendingDueNote: dueAlertMessage,
          },
        });
      }
    } else if (prevDueNum > 0 && flat.manualDue > 0) {
      updatedManualDue = Math.max(0, flat.manualDue - prevDueNum);
      await prisma.flat.update({
        where: { id: flatId },
        data: {
          manualDue: updatedManualDue,
          ...(updatedManualDue === 0 ? { pendingDueAlert: 0, pendingDueNote: null } : {}),
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'RECORD_RENT_DETAIL_ENTRY',
        entity: 'PAYMENT',
        entityId: payment.id,
        details: JSON.stringify({
          receiptNo,
          flatCode: flat.code,
          month,
          totalPayable,
          paidAmount: paidNum,
          remainingAmount,
          addRemainingToDue,
        }),
      },
    });

    invalidateBootstrapCache();
    return NextResponse.json({
      success: true,
      message:
        remainingAmount > 0
          ? `আংশিক পরিশোধ সংরক্ষিত হয়েছে! অবশিষ্ট ৳${remainingAmount.toLocaleString('en-IN')} বকেয়া রয়েছে।`
          : `${formatUnitLabel(flat, 'bn')} এর ${billingPeriod} এর ভাড়ার হিসাব সফলভাবে সংরক্ষিত হয়েছে।`,
      payment,
      remainingAmount,
      updatedManualDue,
      dueAlertMessage,
    });
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}
