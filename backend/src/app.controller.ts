import { Controller, Get } from "@nestjs/common";
import { externalSchedulersDisabled, sportterySchedulerDisabled } from "./common/scheduler/scheduler-flags";

@Controller()
export class AppController {
  @Get()
  getStatus() {
    return {
      name: "AI Football Trading Lab API",
      status: "ok",
      schedulerSafety: {
        externalSchedulersDisabled: externalSchedulersDisabled(),
        sportterySchedulerDisabled: sportterySchedulerDisabled(),
      },
    };
  }
}
