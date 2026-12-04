import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession, handleApiAuthError } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';
import { amountInBengaliWords } from '@/lib/numbers';
import { formatUnitLabel, getPreviousMonthInfo } from '@/lib/units';

const MONTH_NAMES_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BENGALI_TO_EN_MONTH: Record<string, string> = {
  'জানুয়ারি': 'Jan',
  'ফেব্রুয়ারি': 'Feb',
  'মার্চ': 'Mar',
  'এপ্রিল': 'Apr',
  'মে': 'May',
  'জুন': 'Jun',
  'জুলাই': 'Jul',
  'আগস্ট': 'Aug',
  'সেপ্টেম্বর': 'Sep',
  'অক্টোবর': 'Oct',
  'নভেম্বর': 'Nov',
  'ডিসেম্বর': 'Dec',
};

const BENGALI_MONTH_NUM: Record<string, string> = {
  'জানুয়ারি': '01',
  'ফেব্রুয়ারি': '02',
  'মার্চ': '03',
  'এপ্রিল': '04',
  'মে': '05',
  'জুন': '06',
  'জুলাই': '07',
  'আগস্ট': '08',
  'সেপ্টেম্বর': '09',
  'অক্টোবর': '10',
  'নভেম্বর': '11',
  'ডিসেম্বর': '12',
};

export async function POST(req: Request) {
  try {
    const session = await requireAdminSession();
    const body = await req.json();

    const {
      flatId,
      tenantName,
      tenantPhone,
      day,
      monthName,
      year,
      billingMonth, // Format: YYYY-MM
      baseRent,
      liftFee,
      currentBill = 0,
      parkingCharge = 0,
      extraCharge = 0,
      extraChargeLabel = 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
      applyExtraToAll = false,
      previousDue = 0,
      paidAmount,
      paymentMethod = 'CASH',
      referenceNo = '',
      adminNote = '',
      addRemainingToDue = true,
    } = body;

    if (!flatId) {
      return NextResponse.json({ error: 'ফ্ল্যাট নির্বাচন আবশ্যক' }, { status: 400 });
    }

    if (paidAmount === undefined || paidAmount === null || paidAmount === '' || isNaN(Number(paidAmount))) {
      return NextResponse.json({ error: 'পরিশোধিত টাকার পরিমাণ দেওয়া আবশ্যক' }, { status: 400 });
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
    const paidAmountNum = Number(paidAmount);

    if (
      [baseRentNum, liftFeeNum, currentBillNum, parkingChargeNum, extraChargeNum, prevDueNum, paidAmountNum].some(
        (n) => !Number.isFinite(n) || n < 0
      )
    ) {
      return NextResponse.json({ error: 'সকল টাকার পরিমাণ শূন্য বা ধনাত্মক সংখ্যা হতে হবে' }, { status: 400 });
    }

    const totalPayable =
      baseRentNum + liftFeeNum + currentBillNum + parkingChargeNum + extraChargeNum + prevDueNum;
    const balanceDue = Math.max(0, totalPayable - paidAmountNum);

    const finalYear = Number(year || new Date().getFullYear());
    const finalMonthName = monthName || 'ডিসেম্বর';
    const derivedMonthNum = BENGALI_MONTH_NUM[finalMonthName] || String(new Date().getMonth() + 1).padStart(2, '0');
    const issueMonthStr = `${finalYear}-${derivedMonthNum}`;
    const prevBillingMonth = getPreviousMonthInfo(issueMonthStr);
    const targetMonth = prevBillingMonth.monthStr;
    void billingMonth; // Invoice billing month is always 1 month before the receipt date

    // Fast Bulk Extra Charge application if selected
    if (applyExtraToAll && extraChargeNum > 0) {
      const allRentable = await prisma.flat.findMany({
        where: { type: { not: 'OWNER' } },
        select: { id: true },
      });

      const records = allRentable
        .filter((rf) => rf.id !== flatId)
        .map((rf) => ({
          flatId: rf.id,
          month: targetMonth,
          category: 'SERVICE',
          label: extraChargeLabel,
          amount: extraChargeNum,
          status: 'UNPAID',
        }));

      if (records.length > 0) {
        await prisma.extraCharge.createMany({ data: records });
      }
    }

    // Save extra charge for this flat if > 0
    if (extraChargeNum > 0) {
      await prisma.extraCharge.create({
        data: {
          flatId,
          month: targetMonth,
          category: 'SERVICE',
          label: extraChargeLabel,
          amount: extraChargeNum,
          status: paidAmountNum >= totalPayable ? 'PAID' : 'PARTIAL',
        },
      });
    }

    // Optional Day handling (date isn't mandatory!)
    const now = new Date();
    const parsedDay = day !== undefined && day !== null && day !== '' ? parseInt(String(day), 10) : null;
    const hasDate = Boolean(parsedDay && parsedDay >= 1 && parsedDay <= 31);
    const formattedDate = hasDate
      ? `${parsedDay} ${finalMonthName} ${finalYear}`
      : `${finalMonthName} ${finalYear} (তারিখ উল্লেখ নেই)`;

    let monthAbbr = MONTH_NAMES_EN[now.getMonth()];
    if (monthName && BENGALI_TO_EN_MONTH[monthName]) {
      monthAbbr = BENGALI_TO_EN_MONTH[monthName];
    } else if (issueMonthStr && issueMonthStr.includes('-')) {
      const mNum = parseInt(issueMonthStr.split('-')[1], 10);
      if (!isNaN(mNum) && mNum >= 1 && mNum <= 12) {
        monthAbbr = MONTH_NAMES_EN[mNum - 1];
      }
    }

    const baseReceiptNo = `ST-${flat.code}-${monthAbbr}${hasDate ? parsedDay : 'M'}`;
    let receiptNo = baseReceiptNo;

    const existingReceipts = await prisma.payment.findMany({
      where: {
        receiptNo: {
          startsWith: baseReceiptNo,
        },
      },
      select: { receiptNo: true },
    });

    if (existingReceipts.length > 0) {
      const existingSet = new Set(existingReceipts.map((p) => p.receiptNo));
      if (existingSet.has(baseReceiptNo)) {
        let suffix = 2;
        while (existingSet.has(`${baseReceiptNo}-${suffix}`)) {
          suffix++;
        }
        receiptNo = `${baseReceiptNo}-${suffix}`;
      }
    }

    let paidOnDate = new Date();
    if (hasDate && parsedDay) {
      const candidate = new Date(`${issueMonthStr}-${String(parsedDay).padStart(2, '0')}T12:00:00+06:00`);
      if (!isNaN(candidate.getTime())) paidOnDate = candidate;
    }

    const activeTenant = flat.leases[0]?.tenant;
    const resolvedTenantName = tenantName?.trim() || activeTenant?.fullNameBn || 'সম্মানিত বাসিন্দা';
    const resolvedTenantPhone = tenantPhone?.trim() || activeTenant?.phone || '';
    const unitLabel = formatUnitLabel(flat, 'bn');

    // Complete breakdown metadata stored as JSON in payment notes
    const receiptMeta = {
      isCustomReport: true,
      tenantName: resolvedTenantName,
      tenantPhone: resolvedTenantPhone,
      flatCode: flat.code,
      flatType: flat.type,
      unitLabel,
      floorBn: flat.floor.labelBn,
      floorEn: flat.floor.labelEn,
      day: hasDate ? parsedDay : null,
      hasDate,
      issueMonthName: finalMonthName,
      issueYear: finalYear,
      monthName: prevBillingMonth.monthNameBn,
      year: prevBillingMonth.year,
      formattedDate,
      billingPeriod: prevBillingMonth.labelBn,
      billingPeriodShifted: true,
      baseRent: baseRentNum,
      liftFee: liftFeeNum,
      currentBill: currentBillNum,
      parkingCharge: parkingChargeNum,
      extraCharge: extraChargeNum,
      extraChargeLabel,
      previousDue: prevDueNum,
      totalPayable,
      paidAmount: paidAmountNum,
      balanceDue,
      paymentMethod,
      referenceNo,
      adminNote,
    };

    const payment = await prisma.payment.create({
      data: {
        flatId,
        month: targetMonth,
        amount: paidAmountNum,
        paidOn: paidOnDate,
        method: paymentMethod,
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
        remainingAmount: balanceDue,
        hasDate,
        billingPeriod: receiptMeta.billingPeriod,
        notes: JSON.stringify(receiptMeta),
        status: 'APPROVED',
      },
    });

    // Update RentCharge status if one exists for targetMonth
    const existingRentCharge = await prisma.rentCharge.findUnique({
      where: {
        flatId_month: {
          flatId,
          month: targetMonth,
        },
      },
    });

    if (existingRentCharge) {
      const newPaid = existingRentCharge.paidAmount + paidAmountNum;
      await prisma.rentCharge.update({
        where: { id: existingRentCharge.id },
        data: {
          paidAmount: newPaid,
          status: newPaid >= existingRentCharge.amount ? 'PAID' : 'PARTIAL',
        },
      });
    }

    // Update manual বকেয়া and partial payment system alert
    let updatedManualDue = flat.manualDue;
    let dueAlertMessage = '';
    if (balanceDue > 0) {
      if (addRemainingToDue) {
        updatedManualDue = Math.max(0, flat.manualDue - prevDueNum) + balanceDue;
        dueAlertMessage = `${receiptMeta.billingPeriod} এর আংশিক পরিশোধ থেকে অবশিষ্ট ৳${balanceDue.toLocaleString('en-IN')} বকেয়াতে যুক্ত হয়েছে।`;
        await prisma.flat.update({
          where: { id: flatId },
          data: {
            manualDue: updatedManualDue,
            pendingDueAlert: balanceDue,
            pendingDueNote: dueAlertMessage,
          },
        });
      } else {
        dueAlertMessage = `${receiptMeta.billingPeriod} এর আংশিক পরিশোধ থেকে অবশিষ্ট ৳${balanceDue.toLocaleString('en-IN')} বকেয়াতে যোগ করার জন্য অপেক্ষমাণ।`;
        await prisma.flat.update({
          where: { id: flatId },
          data: {
            pendingDueAlert: balanceDue,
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

    const receiptData = {
      receiptNo: payment.receiptNo,
      flatCode: flat.code,
      flatType: flat.type,
      unitLabel,
      floorEn: flat.floor.labelEn,
      floorBn: flat.floor.labelBn,
      tenantNameBn: receiptMeta.tenantName,
      tenantNameEn: activeTenant?.fullNameEn || 'Tenant',
      tenantPhone: receiptMeta.tenantPhone,
      moveInDate: activeTenant?.moveInDate || null,
      month: payment.month,
      paidOn: payment.paidOn,
      formattedDate,
      hasDate,
      billingPeriod: receiptMeta.billingPeriod,
      billingPeriodShifted: true,
      day: hasDate ? parsedDay : null,
      monthName: prevBillingMonth.monthNameBn,
      year: prevBillingMonth.year,
      method: paymentMethod,
      referenceNo: referenceNo || null,
      notes: adminNote || '',
      amount: paidAmountNum,
      amountInWordsBn: amountInBengaliWords(paidAmountNum),
      baseRentPortion: baseRentNum,
      liftPortion: liftFeeNum,
      currentBill: currentBillNum,
      parkingCharge: parkingChargeNum,
      extraCharge: extraChargeNum,
      extraChargeLabel,
      previousDue: prevDueNum,
      totalPayable,
      paidAmount: paidAmountNum,
      balanceDue,
      building: {
        nameBn: 'সাঈদী টাওয়ার',
        nameEn: 'Sayedi Tower',
        addressBn: 'চৌধুরী সড়ক, বোয়ালিয়ারকুল, লোহাগাড়া, চট্টগ্রাম',
        addressEn: 'Chowdhury Road, Boaliarkul, Lohagara, Chattogram',
        phoneOwner: '01815826053',
        phoneSecondary: '01632-443446',
      },
    };

    prisma.auditLog.create({
      data: {
        actorId: session.userId,
        action: 'GENERATE_CUSTOM_RECEIPT',
        entity: 'PAYMENT',
        entityId: payment.id,
        details: JSON.stringify({
          receiptNo,
          flatCode: flat.code,
          tenantName: receiptMeta.tenantName,
          totalPayable,
          paidAmount: paidAmountNum,
          balanceDue,
          currentBill: currentBillNum,
          parkingCharge: parkingChargeNum,
          previousDue: prevDueNum,
          extraCharge: extraChargeNum,
        }),
      },
    }).catch(console.error);

    invalidateBootstrapCache();

    return NextResponse.json({
      success: true,
      message: `${unitLabel} এর জন্য ভাড়ার রশিদ নং ${receiptNo} সফলভাবে তৈরি হয়েছে।`,
      receiptNo,
      receipt: receiptData,
      payment,
      balanceDue,
      updatedManualDue,
      dueAlertMessage,
    });
  } catch (error: unknown) {
    return handleApiAuthError(error);
  }
}
