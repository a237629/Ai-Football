import { Body, Controller, Post } from "@nestjs/common";
import { TeamAssetResolver } from "./team-asset-resolver.service";

@Controller(["team-assets", "api/team-assets"])
export class TeamAssetController {
  constructor(private readonly assets: TeamAssetResolver) {}
  @Post("broken")
  broken(@Body() body: { logoUrl: string; teamName?: string; businessDate?: string }) {
    return this.assets.recordBrokenLogo(body);
  }
}
