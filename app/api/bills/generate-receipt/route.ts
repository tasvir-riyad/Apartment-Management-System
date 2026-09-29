import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { invalidateBootstrapCache } from '@/lib/cache';
import { amountInBengaliWords } from '@/lib/numbers';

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
      extraCharge = 0,
      extraChargeLabel = 'অতিরিক্ত সার্ভিস ও বিবিধ চার্জ',
      applyExtraToAll = false,
      previousDue = 0,
      paidAmount,
      paymentMethod = 'CASH',
      referenceNo = '',
      adminNote = '',
    } = body;

    if (!flatId) {
      return NextResponse.json({ error: 'ফ্ল্যাট নির্বাচন আবশ্যক' }, { status: 400 });
    }

    const flat = await prisma.flat.findUnique({
      where: { id: flatId },
      include: {
        floor: true,
        leases: {
          where: { status: 'ACTIVE' },
          include: { tenant: true },
        },
      },
    });

    if (!flat) {
      return NextResponse.json({ error: 'ফ্ল্যাট পাওয়া যায়নি' }, { status: 404 });
    }

    const baseRentNum = Number(baseRent ?? flat.baseRent);
    const liftFeeNum = Number(liftFee ?? flat.liftFee);
    const extraChargeNum = Number(extraCharge ?? 0);
    const prevDueNum = Number(previousDue ?? 0);

    const totalPayable = baseRentNum + liftFeeNum + extraChargeNum + prevDueNum;
    const paidAmountNum = Number(paidAmount !== undefined ? paidAmount : totalPayable);
    const balanceDue = Math.max(0, totalPayable - paidAmountNum);

    const targetMonth =
      billingMonth ||
      `${year || new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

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

    // Format display date
    const now = new Date();
    const finalDay = day || now.getDate();
    const finalMonthName = monthName || 'সেপ্টেম্বর';
    const finalYear = year || now.getFullYear();
    const formattedDate = `${finalDay} ${finalMonthName} ${finalYear}`;

    // Receipt number format: ST-A2-Sep30
    let monthAbbr = MONTH_NAMES_EN[now.getMonth()];
    if (monthName && BENGALI_TO_EN_MONTH[monthName]) {
      monthAbbr = BENGALI_TO_EN_MONTH[monthName];
    } else if (targetMonth && targetMonth.includes('-')) {
      const mNum = parseInt(targetMonth.split('-')[1], 10);
      if (!isNaN(mNum) && mNum >= 1 && mNum <= 12) {
        monthAbbr = MONTH_NAMES_EN[mNum - 1];
      }
    }

    const baseReceiptNo = `ST-${flat.code}-${monthAbbr}${finalDay}`;
    let receiptNo = baseReceiptNo;

    // Check unique constraint: append -2, -3... only if same receiptNo exists (single DB roundtrip)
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

    // Complete breakdown metadata stored as JSON in payment notes
    const receiptMeta = {
      isCustomReport: true,
      tenantName: tenantName?.trim() || flat.leases[0]?.tenant?.fullNameBn || 'সম্মানিত বাসিন্দা',
      tenantPhone: tenantPhone || flat.leases[0]?.tenant?.phone || '',
      flatCode: flat.code,
      floorBn: flat.floor.labelBn,
      floorEn: flat.floor.labelEn,
      day: finalDay,
      monthName: finalMonthName,
      year: finalYear,
      formattedDate,
      billingPeriod: `${finalMonthName} ${finalYear}`,
      baseRent: baseRentNum,
      liftFee: liftFeeNum,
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
        paidOn: new Date(),
        method: paymentMethod,
        referenceNo: referenceNo || null,
        receiptNo,
        receivedByUserId: session.userId,
        notes: JSON.stringify(receiptMeta),
        status: 'APPROVED',
      },
    });

    // Update RentCharge status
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

    // Construct full receipt object to return immediately (eliminates secondary fetch roundtrip)
    const receiptData = {
      receiptNo: payment.receiptNo,
      flatCode: flat.code,
      floorEn: flat.floor.labelEn,
      floorBn: flat.floor.labelBn,
      tenantNameBn: receiptMeta.tenantName,
      tenantNameEn: flat.leases[0]?.tenant?.fullNameEn || 'Tenant',
      tenantPhone: receiptMeta.tenantPhone,
      month: payment.month,
      paidOn: payment.paidOn,
      formattedDate,
      billingPeriod: receiptMeta.billingPeriod,
      day: finalDay,
      monthName: finalMonthName,
      year: finalYear,
      method: paymentMethod,
      referenceNo: referenceNo || null,
      notes: adminNote || '',
      amount: paidAmountNum,
      amountInWordsBn: amountInBengaliWords(paidAmountNum),
      baseRentPortion: baseRentNum,
      liftPortion: liftFeeNum,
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

    // Non-blocking audit log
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
          previousDue: prevDueNum,
          extraCharge: extraChargeNum,
        }),
      },
    }).catch(console.error);

    invalidateBootstrapCache();

    return NextResponse.json({
      success: true,
      message: `ফ্ল্যাট ${flat.code} এর জন্য অফিসিয়াল মানি রিসিট নং ${receiptNo} সফলভাবে তৈরি হয়েছে।`,
      receiptNo,
      receipt: receiptData,
      payment,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
