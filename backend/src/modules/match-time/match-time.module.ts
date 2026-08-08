import { Global, Module } from "@nestjs/common";
import { MatchTimeService } from "./match-time.service";
@Global()
@Module({ providers: [MatchTimeService], exports: [MatchTimeService] })
export class MatchTimeModule {}
