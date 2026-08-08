import { Controller, Delete, Get, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FavoriteService } from "./favorite.service";
@UseGuards(AuthGuard("jwt")) @Controller("favorites")
export class FavoriteController {
  constructor(private readonly service: FavoriteService) {}
  @Post(":matchId") add(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number) { return this.service.add(req.user.userId, id); }
  @Delete(":matchId") remove(@Req() req: { user: { userId: number } }, @Param("matchId", ParseIntPipe) id: number) { return this.service.remove(req.user.userId, id); }
  @Get() list(@Req() req: { user: { userId: number } }) { return this.service.list(req.user.userId); }
}
