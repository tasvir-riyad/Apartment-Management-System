import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdminSession } from '@/lib/auth';
import { calculateAllFlatBalances } from '@/lib/billing';
import { getBootstrapCache, setBootstrapCache, invalidateBootstrapCache } from '@/lib/cache';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const session = await requireAdminSession();

    const { searchParams } = new URL(req.url);
    const forceRefresh = searchParams.get('refresh') === 'true';

    if (!forceRefresh) {
      const cached = getBootstrapCache();
      if (cached) {
        return NextResponse.json({
          ...cached,
          user: {
            id: session.userId,
            username: session.username,
            email: session.email,
            role: session.role,
            flatId: session.flatId,
            flatCode: session.flatCode,
          },
          fromCache: true,
        });
      }
    } else {
      invalidateBootstrapCache();
    }

    const DOC_METADATA_SELECT = {
      id: true,
      tenantId: true,
      flatId: true,
      type: true,
      fileUrl: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      status: true,
      reviewNote: true,
      uploadedAt: true,
    } as const;

    // Fetch all administrative datasets concurrently in one roundtrip with minimal projection
    const [floors, flatSummaries, payments, tenants] = await Promise.all([
      // 1. Floors & Flats (Level 1 to Level 8 ascending)
      prisma.floor.findMany({
        orderBy: { level: 'asc' },
        select: {
          id: true,
          level: true,
          labelBn: true,
          labelEn: true,
          isRooftop: true,
          hasParking: true,
          flats: {
            orderBy: { code: 'asc' },
            select: {
              id: true,
              code: true,
              type: true,
              status: true,
              baseRent: true,
              liftFee: true,
              currentBill: true,
              parkingCharge: true,
              manualDue: true,
              pendingDueAlert: true,
              pendingDueNote: true,
              leases: {
                where: {
                  status: 'ACTIVE',
                  tenant: { isActive: true },
                },
                select: {
                  id: true,
                  status: true,
                  securityDeposit: true,
                  tenant: {
                    select: {
                      id: true,
                      flatId: true,
                      isActive: true,
                      fullNameBn: true,
                      fullNameEn: true,
                      phone: true,
                      altPhone: true,
                      nationalId: true,
                      occupation: true,
                      permanentAddress: true,
                      familyMembersCount: true,
                      advanceAmount: true,
                      moveInDate: true,
                    },
                  },
                },
              },
              documents: {
                orderBy: { uploadedAt: 'desc' },
                select: DOC_METADATA_SELECT,
              },
            },
          },
        },
      }),

      // 2. High-speed Dues & Ledger Balance
      calculateAllFlatBalances(),

      // 3. Payments ledger (scalar projection only — avoids duplicating flat/tenant objects 500x)
      prisma.payment.findMany({
        where: { isDeleted: false },
        orderBy: [{ month: 'desc' }, { paidOn: 'desc' }],
        take: 300,
        select: {
          id: true,
          flatId: true,
          month: true,
          amount: true,
          paidOn: true,
          method: true,
          referenceNo: true,
          receiptNo: true,
          notes: true,
          baseRent: true,
          liftFee: true,
          currentBill: true,
          parkingCharge: true,
          extraCharge: true,
          extraChargeLabel: true,
          previousDue: true,
          totalPayable: true,
          remainingAmount: true,
          hasDate: true,
          billingPeriod: true,
          isDeleted: true,
        },
      }),

      // 4. Active Tenants directory
      prisma.tenant.findMany({
        where: { isActive: true },
        orderBy: { moveInDate: 'desc' },
        select: {
          id: true,
          flatId: true,
          isActive: true,
          fullNameBn: true,
          fullNameEn: true,
          phone: true,
          altPhone: true,
          nationalId: true,
          occupation: true,
          permanentAddress: true,
          familyMembersCount: true,
          advanceAmount: true,
          moveInDate: true,
          leases: {
            where: { status: 'ACTIVE' },
            select: { id: true, securityDeposit: true, status: true },
          },
        },
      }),
    ]);

    // Aggregate statistics for dues summary (only occupied rentable units count toward expected monthly rent)
    let totalExpectedMonthly = 0;
    let totalExpectedBaseRentOnly = 0;
    let totalFullCapacityMonthly = 0;
    let totalDueOverall = 0;
    let totalPaidOverall = 0;
    let flatsOverThresholdCount = 0;

    for (const s of flatSummaries) {
      if (s.type !== 'OWNER') {
        totalFullCapacityMonthly += s.baseRent + s.liftFee;
        if (s.isOccupied) {
          totalExpectedMonthly += s.baseRent + s.liftFee;
          totalExpectedBaseRentOnly += s.baseRent;
        }
      }
      totalDueOverall += s.totalDue;
      totalPaidOverall += s.totalPaid;
      if (s.isOverdueThreshold) {
        flatsOverThresholdCount++;
      }
    }

    const responseData = {
      success: true,
      floors,
      duesData: {
        success: true,
        summary: {
          totalExpectedMonthly,
          totalExpectedBaseRentOnly,
          totalFullCapacityMonthly,
          totalDueOverall,
          totalPaidOverall,
          flatsOverThresholdCount,
          threshold: 30000,
        },
        flats: flatSummaries,
      },
      payments,
      tenants,
    };

    setBootstrapCache(responseData);

    return NextResponse.json({
      ...responseData,
      user: {
        id: session.userId,
        username: session.username,
        email: session.email,
        role: session.role,
        flatId: session.flatId,
        flatCode: session.flatCode,
      },
    });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED_ADMIN' || error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
