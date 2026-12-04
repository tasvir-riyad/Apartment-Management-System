import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { amountInBengaliWords } from '@/lib/numbers';
import { formatMonthLabelBn, formatUnitLabel, resolveBillingPeriodBn } from '@/lib/units';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ receiptNo: string }> }
) {
  try {
    const { receiptNo } = await params;
    if (!receiptNo) {
      return NextResponse.json({ error: 'Receipt number is required' }, { status: 400 });
    }

    const payment = await prisma.payment.findUnique({
      where: { receiptNo },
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

    if (!payment || payment.isDeleted) {
      return NextResponse.json({ error: 'রসিদ পাওয়া যায়নি (Receipt not found)' }, { status: 404 });
    }

    // Rent charge breakdown for the month
    const rentCharge = await prisma.rentCharge.findUnique({
      where: {
        flatId_month: {
          flatId: payment.flatId,
          month: payment.month,
        },
      },
    });

    const tenant = payment.flat.leases[0]?.tenant;

    // Try parsing notes if JSON
    let meta: any = null;
    if (payment.notes) {
      try {
        meta = JSON.parse(payment.notes);
      } catch (e) {
        meta = null;
      }
    }

    const baseRentPortion = meta?.baseRent ?? payment.baseRent ?? rentCharge?.rentAmount ?? payment.flat.baseRent;
    const liftPortion = meta?.liftFee ?? payment.liftFee ?? rentCharge?.liftAmount ?? payment.flat.liftFee;
    const currentBill = meta?.currentBill ?? payment.currentBill ?? 0;
    const parkingCharge = meta?.parkingCharge ?? payment.parkingCharge ?? 0;
    const extraCharge = meta?.extraCharge ?? payment.extraCharge ?? 0;
    const extraChargeLabel = meta?.extraChargeLabel || payment.extraChargeLabel || 'অতিরিক্ত সার্ভিস চার্জ';
    const previousDue = meta?.previousDue ?? payment.previousDue ?? 0;
    const totalPayable =
      meta?.totalPayable ??
      payment.totalPayable ??
      baseRentPortion + liftPortion + currentBill + parkingCharge + extraCharge + previousDue;
    const balanceDue = meta?.balanceDue ?? payment.remainingAmount ?? Math.max(0, totalPayable - payment.amount);
    const hasDate = meta?.hasDate ?? payment.hasDate ?? true;
    const resolvedBilling = resolveBillingPeriodBn({
      billingPeriod: meta?.billingPeriod || payment.billingPeriod || formatMonthLabelBn(payment.month),
      month: payment.month,
      hasDate,
      billingPeriodShifted: Boolean(meta?.billingPeriodShifted),
    });

    const receiptData = {
      receiptNo: payment.receiptNo,
      flatCode: payment.flat.code,
      flatType: payment.flat.type,
      unitLabel: meta?.unitLabel || formatUnitLabel(payment.flat, 'bn'),
      floorEn: payment.flat.floor.labelEn,
      floorBn: payment.flat.floor.labelBn,
      tenantNameBn: meta?.tenantName || tenant?.fullNameBn || 'সম্মানিত ভাড়াটিয়া',
      tenantNameEn: tenant?.fullNameEn || 'Tenant',
      tenantPhone: meta?.tenantPhone || tenant?.phone || '',
      moveInDate: tenant?.moveInDate || null,
      month: payment.month,
      paidOn: payment.paidOn,
      formattedDate: meta?.formattedDate || null,
      hasDate,
      billingPeriod: resolvedBilling.billingPeriod,
      billingPeriodShifted: true,
      day: meta?.day || null,
      monthName: resolvedBilling.billingPeriod.split(' ')[0] || meta?.monthName || null,
      year: resolvedBilling.billingPeriod.split(' ')[1] || meta?.year || null,
      method: meta?.paymentMethod || payment.method,
      referenceNo: meta?.referenceNo || payment.referenceNo,
      notes: meta?.adminNote || (typeof payment.notes === 'string' && !meta ? payment.notes : ''),
      amount: payment.amount,
      amountInWordsBn: amountInBengaliWords(payment.amount),
      baseRentPortion,
      liftPortion,
      currentBill,
      parkingCharge,
      extraCharge,
      extraChargeLabel,
      previousDue,
      totalPayable,
      paidAmount: payment.amount,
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

    return NextResponse.json({ success: true, receipt: receiptData });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
