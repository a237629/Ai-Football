import { Controller, Get } from "@nestjs/common";

@Controller()
export class AppController {
  @Get()
  getStatus() {
    return { name: "AI Football Trading Lab API", status: "ok" };
  }
}

