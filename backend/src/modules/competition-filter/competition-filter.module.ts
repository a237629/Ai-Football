import { Global, Module } from "@nestjs/common";
import { CompetitionFilterService } from "./competition-filter.service";
@Global()
@Module({ providers: [CompetitionFilterService], exports: [CompetitionFilterService] })
export class CompetitionFilterModule {}
