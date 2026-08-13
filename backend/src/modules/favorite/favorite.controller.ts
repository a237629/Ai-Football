import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FavoriteService } from "./favorite.service";
@UseGuards(AuthGuard("jwt")) @Controller("favorites")
export class FavoriteController {
  constructor(private readonly service: FavoriteService) {}
  @Post(":matchId") add(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number) { return this.service.add(req.user.userId, id); }
  @Delete(":matchId") remove(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number) { return this.service.remove(req.user.userId, id); }
  @Get() list(@Req() req: { user: { userId: number } }) { return this.service.list(req.user.userId); }
}

@UseGuards(AuthGuard("jwt")) @Controller("api/favorite")
export class FavoriteMatchApiController {
  constructor(private readonly service: FavoriteService) {}
  @Post("match") add(@Req() req: { user: { userId: number } }, @Body() body: { aggregatedMatchId: number }) { return this.service.add(req.user.userId, Number(body.aggregatedMatchId)); }
  @Get("matches") list(@Req() req: { user: { userId: number } }) { return this.service.list(req.user.userId); }
}
