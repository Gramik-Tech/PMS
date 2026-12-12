import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export function guestReaderKey(email: string) {
  return `guest:${email.trim().toLowerCase()}`;
}

export function staffReaderKey(userId: string) {
  return `staff:${userId}`;
}

/** Unread peer messages per ticket (WhatsApp-style). */
export async function unreadCountsForTickets(
  prisma: PrismaService,
  ticketIds: string[],
  readerKey: string,
  /** Count messages from the other party */
  peerIsStaff: boolean,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!ticketIds.length) return map;

  // No cursor yet: only count recent peer msgs (7d) so old tickets don't flood badges.
  const rows = await prisma.$queryRaw<Array<{ ticketId: string; cnt: bigint }>>(
    Prisma.sql`
      SELECT c."ticketId" AS "ticketId", COUNT(*)::bigint AS cnt
      FROM "GuestTicketComment" c
      LEFT JOIN "GuestTicketReadCursor" r
        ON r."ticketId" = c."ticketId" AND r."readerKey" = ${readerKey}
      WHERE c."ticketId" IN (${Prisma.join(ticketIds)})
        AND c."isStaff" = ${peerIsStaff}
        AND (
          (r."lastReadAt" IS NOT NULL AND c."createdAt" > r."lastReadAt")
          OR (r."lastReadAt" IS NULL AND c."createdAt" > NOW() - INTERVAL '7 days')
        )
      GROUP BY c."ticketId"
    `,
  );

  for (const id of ticketIds) map.set(id, 0);
  for (const row of rows) map.set(row.ticketId, Number(row.cnt));
  return map;
}

export async function markTicketRead(
  prisma: PrismaService,
  ticketId: string,
  readerKey: string,
) {
  const now = new Date();
  await prisma.guestTicketReadCursor.upsert({
    where: {
      ticketId_readerKey: { ticketId, readerKey },
    },
    create: {
      ticketId,
      readerKey,
      lastReadAt: now,
    },
    update: {
      lastReadAt: now,
    },
  });
}
