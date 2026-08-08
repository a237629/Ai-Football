import { Module } from "@nestjs/common"; import { MatchModule } from "../match/match.module"; import { FavoriteController } from "./favorite.controller"; import { FavoriteService } from "./favorite.service";
@Module({ imports: [MatchModule], controllers: [FavoriteController], providers: [FavoriteService] }) export class FavoriteModule {}
