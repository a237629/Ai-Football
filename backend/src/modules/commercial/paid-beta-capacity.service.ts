import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { PaidBetaConfigService } from "./paid-beta-config.service";

type Cohort = "NORMAL" | "PAID_BETA" | "INTERNAL_TEST";
const COHORTS = new Set<Cohort>(["NORMAL", "PAID_BETA", "INTERNAL_TEST"]);

@Injectable()
export class PaidBetaCapacityService {
  constructor(private readonly prisma: PrismaService, private readonly config: PaidBetaConfigService) {}

  async snapshot(client: any = this.prisma) {
    const { enabled, maxUsers } = this.config.snapshot();
    const currentUsers = await client.user.count({ where: { cohort: "PAID_BETA", status: "ACTIVE" } });
    return { enabled, maxUsers, currentUsers, remainingSlots: Math.max(0, maxUsers - currentUsers), isFull: currentUsers >= maxUsers };
  }

  async launchStatus() {
    const capacity = await this.snapshot();
    return {
      ...capacity,
      full: capacity.isFull,
      paymentMode: process.env.PAYMENT_MODE ?? "SANDBOX",
      autoPaymentConfirm: (process.env.AUTO_PAYMENT_CONFIRM ?? "false").toLowerCase() === "true",
      autoExecution: (process.env.AUTO_EXECUTION ?? "false").toLowerCase() === "true",
    };
  }

  async setCohort(adminUserId: number, userId: number, target: string, reason?: string) {
    if (!COHORTS.has(target as Cohort)) throw new BadRequestException("INVALID_USER_COHORT");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.prisma.$transaction(async tx => {
          const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, status: true, cohort: true } });
          if (!user) throw new NotFoundException("USER_NOT_FOUND");
          if (user.status !== "ACTIVE") throw new BadRequestException("USER_NOT_ACTIVE");
          const previous = user.cohort as Cohort;
          const next = target as Cohort;
          if (previous === next) return { id: user.id, cohort: next, idempotent: true, capacity: await this.snapshot(tx) };
          if (next === "PAID_BETA") {
            const capacity = await this.snapshot(tx);
            if (capacity.isFull) throw new ConflictException({ code: "PAID_BETA_CAPACITY_REACHED", ...capacity });
          }
          const updated = await tx.user.updateMany({ where: { id: user.id, status: "ACTIVE", cohort: previous }, data: { cohort: next } });
          if (updated.count !== 1) throw new ConflictException("USER_COHORT_CONFLICT");
          const action = next === "PAID_BETA" ? "BETA_COHORT_ADD" : previous === "PAID_BETA" ? "BETA_COHORT_REMOVE" : "UPDATE_USER_COHORT";
          await tx.paymentAdminAction.create({ data: { adminUserId, action, context: { targetUserId: user.id, previousCohort: previous, newCohort: next, ...(reason ? { reason: reason.slice(0, 160) } : {}) } } });
          return { id: user.id, cohort: next, idempotent: false, capacity: await this.snapshot(tx) };
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034" && attempt < 2) continue;
        throw error;
      }
    }
    throw new ConflictException("USER_COHORT_CONFLICT");
  }
}
