import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FollowService, type FollowPreferences } from "./follow.service";

@UseGuards(AuthGuard("jwt"))
@Controller("follows")
export class FollowController {
  constructor(private readonly service: FollowService) {}
  @Post(":matchId") add(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number, @Body() body?: FollowPreferences) { return this.service.add(req.user.userId, id, body); }
  @Delete(":matchId") remove(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number) { return this.service.remove(req.user.userId, id); }
  @Get() list(@Req() req: { user: { userId: number } }) { return this.service.list(req.user.userId); }
}
