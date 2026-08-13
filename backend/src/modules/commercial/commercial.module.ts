import { Global, Module } from "@nestjs/common";
import { SandboxPaymentController, SubscriptionAliasController, SubscriptionProductController, SubscriptionController } from "./commercial.controller";
import { SubscriptionProductService } from "./subscription-product.service";
import { EntitlementService } from "./entitlement.service";
import { SubscriptionUpgradeService } from "./subscription-upgrade.service";
import { SandboxSubscriptionService } from "./sandbox-subscription.service";
import { OrderStateMachine } from "./order-state-machine.service";
import { MembershipProjectionService } from "./membership-projection.service";
import { SubscriptionLifecycleService } from "./subscription-lifecycle.service";

@Global()
@Module({ controllers: [SubscriptionProductController, SubscriptionController, SubscriptionAliasController, SandboxPaymentController], providers: [SubscriptionProductService, EntitlementService, SubscriptionUpgradeService, SandboxSubscriptionService, OrderStateMachine, MembershipProjectionService, SubscriptionLifecycleService], exports: [SubscriptionProductService, EntitlementService, SubscriptionUpgradeService, SandboxSubscriptionService, OrderStateMachine, MembershipProjectionService, SubscriptionLifecycleService] })
export class CommercialModule {}
