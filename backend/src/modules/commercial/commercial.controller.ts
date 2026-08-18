import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FileInterceptor } from "@nestjs/platform-express";
import { SubscriptionProductService } from "./subscription-product.service";
import { SandboxSubscriptionService } from "./sandbox-subscription.service";
import { AdminGuard } from "./admin.guard";
import { ManualAlipayPaymentAdapter } from "./manual-alipay-payment.service";
import { PaymentAssetStorageService } from "./payment-asset-storage.service";
import { CommercialAnalyticsService } from "./commercial-analytics.service";
type AuthRequest = { user: { userId: number; role: string } };
type UploadedQrFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };

@Controller("api/commercial-analytics") @UseGuards(AuthGuard("jwt"))
export class CommercialAnalyticsController { constructor(private readonly analytics:CommercialAnalyticsService){} @Post("event") event(@Req()req:AuthRequest,@Body()body:{event:string;productCode?:string;orderNo?:string}){return this.analytics.client(req.user.userId,body.event,body.productCode,body.orderNo)} }

@Controller("api/subscription-products") export class SubscriptionProductController { constructor(private readonly products: SubscriptionProductService) {} @Get() list() { return this.products.catalog(); } }
@Controller("api/subscriptions") @UseGuards(AuthGuard("jwt"))
export class SubscriptionController {
  constructor(private readonly subscriptions: SandboxSubscriptionService, private readonly manual: ManualAlipayPaymentAdapter) {}
  @Get("me") snapshot(@Req() req: AuthRequest) { return this.subscriptions.overview(req.user.userId); }
  @Get("orders") orders(@Req() req: AuthRequest) { return this.subscriptions.orders(req.user.userId); }
  @Get("orders/:orderNo") order(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.orderByNo(req.user.userId, orderNo); }
  @Post("orders") create(@Req() req: AuthRequest, @Body() body: { productCode: string }) { return this.manual.enabled() ? this.manual.createOrder(req.user.userId, body.productCode) : this.subscriptions.createOrder(req.user.userId, body.productCode); }
  @Post("orders/:orderNo/sandbox-pay") pay(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { eventId?: string }) { return this.subscriptions.pay(req.user.userId, orderNo, body.eventId); }
  @Post("orders/:orderNo/cancel") cancelOrder(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.cancelOrder(req.user.userId, orderNo); }
  @Post("orders/:orderNo/sandbox-fail") failOrder(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.subscriptions.failOrder(req.user.userId, orderNo); }
  @Post("cancel") cancel(@Req() req: AuthRequest) { return this.subscriptions.cancelSubscription(req.user.userId); }
  @Post("resume") resume(@Req() req: AuthRequest) { return this.subscriptions.resumeSubscription(req.user.userId); }
}

@Controller("api/manual-payment") @UseGuards(AuthGuard("jwt"))
export class ManualPaymentController {
  constructor(private readonly manual: ManualAlipayPaymentAdapter) {}
  @Get(":orderNo") get(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.manual.getOrder(req.user.userId, orderNo); }
  @Get() config(@Req() req: AuthRequest) { return this.manual.configFor(req.user.userId); }
  @Post(":orderNo/submitted") submit(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.manual.submit(req.user.userId, orderNo); }
}

@Controller("api/admin/manual-payment") @UseGuards(AuthGuard("jwt"), AdminGuard)
export class AdminManualPaymentController {
  constructor(private readonly manual: ManualAlipayPaymentAdapter) {}
  @Get("waiting") waiting() { return this.manual.waiting(); }
  @Get("orders") orders() { return this.manual.allOrders(); }
  @Post(":orderNo/confirm") confirm(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.manual.confirm(req.user.userId, orderNo); }
  @Post(":orderNo/not-found") reviewed(@Req() req: AuthRequest, @Param("orderNo") orderNo: string) { return this.manual.reviewed(req.user.userId, orderNo); }
  @Post(":orderNo/cancel") cancel(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { reason: string }) { return this.manual.cancel(req.user.userId, orderNo, body.reason); }
  @Post(":orderNo/issues") issue(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { type: string; notes?: string }) { return this.manual.issue(req.user.userId, orderNo, body.type, body.notes); }
  @Post(":orderNo/refund") refund(@Req() req: AuthRequest, @Param("orderNo") orderNo: string, @Body() body: { reason: string; notes?: string }) { return this.manual.refund(req.user.userId, orderNo, body.reason, body.notes); }
}

@Controller("api/admin/payment-qrcodes") @UseGuards(AuthGuard("jwt"), AdminGuard)
export class AdminPaymentQrController {
  constructor(private readonly manual: ManualAlipayPaymentAdapter, private readonly storage: PaymentAssetStorageService) {}
  @Get() list() { return this.manual.listQr(); }
  @Post() @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  async upload(@Req() req: AuthRequest, @UploadedFile() file: UploadedQrFile, @Body() body: { productCode: string; status?: string; priority?: string }) {
    const imageUrl = await this.storage.store(file);
    return this.manual.addQr(req.user.userId, body.productCode, imageUrl, body.status, Number(body.priority ?? 0));
  }
  @Patch(":id/status") status(@Req() req: AuthRequest, @Param("id", ParseIntPipe) id: number, @Body() body: { status: string }) { return this.manual.setQrStatus(req.user.userId, id, body.status); }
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
