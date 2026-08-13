import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AIHistoryAction, DailyTaskType, RetentionService } from "./retention.service";

type AuthReq = { user: { userId: number } };

@Controller("api/user")
@UseGuards(AuthGuard("jwt"))
export class UserRetentionController {
  constructor(private readonly retention: RetentionService) {}
  @Get("ai-history") history(@Req() req: AuthReq) { return this.retention.history(req.user.userId); }
  @Post("ai-history") record(@Req() req: AuthReq, @Body() body: { aggregatedMatchId: number; action: AIHistoryAction }) { return this.retention.recordHistory(req.user.userId, Number(body.aggregatedMatchId), body.action); }
  @Get("quota") quota(@Req() req: AuthReq) { return this.retention.quota(req.user.userId); }
  @Get("tasks") tasks(@Req() req: AuthReq) { return this.retention.tasks(req.user.userId); }
}

@Controller("api/notifications")
@UseGuards(AuthGuard("jwt"))
export class NotificationController {
  constructor(private readonly retention: RetentionService) {}
  @Get() list(@Req() req: AuthReq) { return this.retention.notifications(req.user.userId); }
}

@Controller("api/tasks")
@UseGuards(AuthGuard("jwt"))
export class DailyTaskController {
  constructor(private readonly retention: RetentionService) {}
  @Post("complete") complete(@Req() req: AuthReq, @Body() body: { taskType: DailyTaskType }) { return this.retention.completeTask(req.user.userId, body.taskType); }
}
