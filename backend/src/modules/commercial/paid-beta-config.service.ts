import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

const DEFAULT_MAX_USERS = 20;

@Injectable()
export class PaidBetaConfigService implements OnModuleInit {
  private readonly logger = new Logger(PaidBetaConfigService.name);
  private invalidMaxUsersLogged = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() { this.maxUsers(); }

  enabled() {
    return (this.config.get<string>("PAID_BETA_ENABLED") ?? "false").toLowerCase() === "true";
  }

  maxUsers() {
    const raw = this.config.get<string>("PAID_BETA_MAX_USERS");
    const parsed = raw == null || raw.trim() === "" ? DEFAULT_MAX_USERS : Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      if (!this.invalidMaxUsersLogged) {
        this.logger.error(`Invalid PAID_BETA_MAX_USERS; using safe fallback ${DEFAULT_MAX_USERS}. Expected an integer between 1 and 1000.`);
        this.invalidMaxUsersLogged = true;
      }
      return DEFAULT_MAX_USERS;
    }
    return parsed;
  }

  snapshot() { return { enabled: this.enabled(), maxUsers: this.maxUsers() }; }
}
