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

    // Fetch all administrative datasets concurrently in one roundtrip
    const [floors, flatSummaries, payments, tenants] = await Promise.all([
      // 1. Floors & Flats
      prisma.floor.findMany({
        orderBy: { level: 'desc' },
        include: {
          flats: {
            orderBy: { code: 'asc' },
            include: {
              leases: {
                where: {
                  status: 'ACTIVE',
                  tenant: { isActive: true },
                },
                include: { tenant: true },
              },
            },
          },
        },
      }),

      // 2. High-speed Dues & Ledger Balance
      calculateAllFlatBalances(),

      // 3. Payments ledger
      prisma.payment.findMany({
        where: { isDeleted: false },
        orderBy: { paidOn: 'desc' },
        take: 100,
        include: {
          flat: {
            include: {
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
      }),

      // 4. Tenants directory
      prisma.tenant.findMany({
        orderBy: { moveInDate: 'desc' },
        include: {
          flat: {
            include: { floor: true },
          },
          leases: {
            where: { status: 'ACTIVE' },
          },
        },
      }),
    ]);

    // Aggregate statistics for dues summary
    let totalExpectedMonthly = 0;
    let totalDueOverall = 0;
    let totalPaidOverall = 0;
    let flatsOverThresholdCount = 0;

    for (const s of flatSummaries) {
      if (s.type !== 'OWNER') {
        totalExpectedMonthly += s.baseRent + s.liftFee;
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
