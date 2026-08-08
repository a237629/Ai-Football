import { Global, Module } from "@nestjs/common";
import { TranslationService } from "./translation.service";
import { LeagueTranslationService } from "./league-translation.service";
import { TeamTranslationService } from "./team-translation.service";

@Global()
@Module({ providers: [LeagueTranslationService, TeamTranslationService, TranslationService], exports: [LeagueTranslationService, TeamTranslationService, TranslationService] })
export class TranslationModule {}
