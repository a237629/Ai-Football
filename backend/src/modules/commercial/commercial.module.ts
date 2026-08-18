import { Global, Module } from "@nestjs/common";
import { AdminManualPaymentController, AdminPaymentQrController, CommercialAnalyticsController, ManualPaymentController, SandboxPaymentController, SubscriptionAliasController, SubscriptionProductController, SubscriptionController } from "./commercial.controller";
import { SubscriptionProductService } from "./subscription-product.service";
import { EntitlementService } from "./entitlement.service";
import { SubscriptionUpgradeService } from "./subscription-upgrade.service";
import { SandboxSubscriptionService } from "./sandbox-subscription.service";
import { OrderStateMachine } from "./order-state-machine.service";
import { MembershipProjectionService } from "./membership-projection.service";
import { SubscriptionLifecycleService } from "./subscription-lifecycle.service";
import { AdminGuard } from "./admin.guard";
import { ManualAlipayPaymentAdapter } from "./manual-alipay-payment.service";
import { PaymentAssetStorageService } from "./payment-asset-storage.service";
import { AdminConsoleController } from "./admin-console.controller";
import { AdminConsoleService } from "./admin-console.service";
import { CommercialAnalyticsService } from "./commercial-analytics.service";
import { PaidBetaReadinessService } from "./paid-beta-readiness.service";
import { AuthModule } from "../../auth/auth.module";
import { PaidBetaConfigService } from "./paid-beta-config.service";
import { PaidBetaCapacityService } from "./paid-beta-capacity.service";
import { BetaOperationalHealthService } from "./beta-operational-health.service";
import { BetaOperationsService } from "./beta-operations.service";
import { BetaFeedbackController } from "./beta-feedback.controller";

@Global()
@Module({ imports: [AuthModule], controllers: [SubscriptionProductController, SubscriptionController, SubscriptionAliasController, SandboxPaymentController, ManualPaymentController, CommercialAnalyticsController, AdminManualPaymentController, AdminPaymentQrController, AdminConsoleController, BetaFeedbackController], providers: [SubscriptionProductService, EntitlementService, SubscriptionUpgradeService, SandboxSubscriptionService, OrderStateMachine, MembershipProjectionService, SubscriptionLifecycleService, ManualAlipayPaymentAdapter, PaymentAssetStorageService, AdminGuard, AdminConsoleService, CommercialAnalyticsService, PaidBetaReadinessService, PaidBetaConfigService, PaidBetaCapacityService, BetaOperationalHealthService, BetaOperationsService], exports: [SubscriptionProductService, EntitlementService, SubscriptionUpgradeService, SandboxSubscriptionService, OrderStateMachine, MembershipProjectionService, SubscriptionLifecycleService, ManualAlipayPaymentAdapter, AdminConsoleService, CommercialAnalyticsService, PaidBetaReadinessService, PaidBetaConfigService, PaidBetaCapacityService, BetaOperationalHealthService, BetaOperationsService] })
export class CommercialModule {}
