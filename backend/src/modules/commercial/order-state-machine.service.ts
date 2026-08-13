import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { ORDER_TRANSITIONS, type DbClient, type OrderState } from "./commerce.types";

@Injectable()
export class OrderStateMachine {
  constructor(private readonly prisma: PrismaService) {}
  async transition(orderId: bigint, target: OrderState, context: Record<string, unknown> = {}, client?: DbClient) {
    const db = client ?? this.prisma;
    const order = await db.subscriptionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException("ORDER_NOT_FOUND");
    const current = order.status as OrderState;
    if (!ORDER_TRANSITIONS[current]?.includes(target)) {
      throw new BadRequestException({ code: "INVALID_ORDER_STATE_TRANSITION", current, target });
    }
    const updated = await db.subscriptionOrder.updateMany({ where: { id: orderId, status: current, version: order.version }, data: { status: target, version: { increment: 1 } } });
    if (updated.count !== 1) throw new ConflictException("ORDER_STATE_CONFLICT");
    await db.subscriptionAuditLog.create({ data: { userId: order.userId, orderId, action: "ORDER_STATE_CHANGED", previousState: { status: current }, newState: { status: target }, context: context as object } });
    return db.subscriptionOrder.findUniqueOrThrow({ where: { id: orderId } });
  }
}
