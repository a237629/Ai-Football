import { Module } from "@nestjs/common";
import { AnalysisModule } from "../analysis/analysis.module";
import { OddsModule } from "../odds/odds.module";
import { MatchController } from "./match.controller";
import { MatchService } from "./match.service";
import { OfficialMatchListService } from "./official-match-list.service";

@Module({ imports: [OddsModule, AnalysisModule], controllers: [MatchController], providers: [MatchService, OfficialMatchListService], exports: [MatchService] })
export class MatchModule {}
