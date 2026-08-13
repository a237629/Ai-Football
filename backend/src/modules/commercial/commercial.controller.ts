import { Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { SubscriptionProductService } from "./subscription-product.service";
import { SandboxSubscriptionService } from "./sandbox-subscription.service";
type AuthRequest = { user: { userId: number } };

@Controller("api/subscription-products") export class SubscriptionProductController { constructor(private readonly products: SubscriptionProductService) {} @Get() list() { return this.products.catalog(); } }
@Controller("api/subscriptions") @UseGuards(AuthGuard("jwt"))
export class SubscriptionController {
  constructor(private readonly subscriptions: SandboxSubscriptionService) {}
  @Get("me") snapshot(@Req() req: AuthRequest) { return this.subscriptions.overview(req.user.userId); }
  @Get("orders") orders(@Req() req: AuthRequest) { return this.subscriptions.orders(req.user.userId); }
  @Get("orders/:orderNo") order(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.orderByNo(req.user.userId, orderNo); }
  @Post("orders") create(@Req() req: AuthRequest, @Body() body: { productCode: string; amount?: number; plan?: string; membershipTier?: string }) { return this.subscriptions.createOrder(req.user.userId, body.productCode, body.amount); }
  @Post("orders/:orderNo/sandbox-pay") pay(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { eventId?: string }) { return this.subscriptions.pay(req.user.userId, orderNo, body.eventId); }
  @Post("orders/:orderNo/cancel") cancelOrder(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.cancelOrder(req.user.userId, orderNo); }
  @Post("orders/:orderNo/sandbox-fail") failOrder(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.failOrder(req.user.userId, orderNo); }
  @Post("cancel") cancel(@Req() req: AuthRequest) { return this.subscriptions.cancelSubscription(req.user.userId); }
  @Post("resume") resume(@Req() req: AuthRequest) { return this.subscriptions.resumeSubscription(req.user.userId); }
}
@Controller("api/subscription") @UseGuards(AuthGuard("jwt"))
export class SubscriptionAliasController {
  constructor(private readonly subscriptions: SandboxSubscriptionService) {}
  @Get("me") me(@Req() req: AuthRequest) { return this.subscriptions.overview(req.user.userId); }
  @Get("orders") orders(@Req() req: AuthRequest) { return this.subscriptions.orders(req.user.userId); }
  @Post("cancel") cancel(@Req() req: AuthRequest) { return this.subscriptions.cancelSubscription(req.user.userId); }
  @Post("resume") resume(@Req() req: AuthRequest) { return this.subscriptions.resumeSubscription(req.user.userId); }
}
@Controller("api/sandbox/payment") @UseGuards(AuthGuard("jwt"))
export class SandboxPaymentController {
  constructor(private readonly subscriptions: SandboxSubscriptionService) {}
  @Post(":orderNo/refund") refund(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { eventId?: string }) { return this.subscriptions.refund(req.user.userId, orderNo, body.eventId); }
}
