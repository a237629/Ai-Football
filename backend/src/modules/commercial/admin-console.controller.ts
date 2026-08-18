import { Body, Controller, Get, Param, ParseIntPipe, Patch, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AdminGuard } from "./admin.guard";
import { AdminConsoleService } from "./admin-console.service";
import { PaidBetaCapacityService } from "./paid-beta-capacity.service";
import { BetaOperationsService } from "./beta-operations.service";

type Request={user:{userId:number;role:string}};
type QueryInput={page?:string;pageSize?:string;search?:string;plan?:string;status?:string;cohort?:string;date?:string;operationalStatus?:string;includeTest?:string};
@Controller("api/admin") @UseGuards(AuthGuard("jwt"),AdminGuard)
export class AdminConsoleController{
 constructor(private readonly console:AdminConsoleService,private readonly capacity:PaidBetaCapacityService,private readonly operations:BetaOperationsService){}
 @Get("session") session(@Req() req:Request){return this.console.session(req.user.userId)}
 @Get("dashboard") dashboard(@Query("includeTest") includeTest?:string){return this.console.dashboard(includeTest==="true")}
 @Get("users") users(@Query() query:QueryInput){return this.console.users(this.input(query))}
 @Patch("users/:id/cohort") cohort(@Req() req:Request,@Param("id",ParseIntPipe) id:number,@Body() body:{cohort:string;reason?:string}){return this.capacity.setCohort(req.user.userId,id,body.cohort,body.reason)}
 @Get("beta/launch-status") launchStatus(){return this.capacity.launchStatus()}
 @Get("beta/operations") betaOperations(){return this.operations.snapshot()}
 @Get("beta/incidents") incidents(){return this.operations.incidents()}
 @Patch("beta/incidents/:id") incident(@Req() req:Request,@Param("id") id:string,@Body() body:{status:string}){return this.operations.updateIncident(req.user.userId,BigInt(id),body.status)}
 @Patch("beta/feedback/:id") feedbackStatus(@Req() req:Request,@Param("id") id:string,@Body() body:{status:string}){return this.operations.updateFeedback(req.user.userId,BigInt(id),body.status)}
 @Get("beta/feedback") feedback(){return this.operations.feedback()}
 @Patch("beta/snapshot") capture(@Req() req:Request){return this.operations.capture(req.user.userId)}
 @Get("memberships") memberships(@Query() query:QueryInput){return this.console.memberships(this.input(query))}
 @Get("orders") orders(@Query() query:QueryInput){return this.console.orders(this.input(query))}
 @Get("refunds") refunds(@Query() query:QueryInput){return this.console.refunds(this.input(query))}
 @Get("audit") audit(@Query() query:QueryInput){return this.console.audit(this.input(query))}
 private input(query:QueryInput){return{...query,page:Number(query.page),pageSize:Number(query.pageSize),includeTest:query.includeTest==="true"}}
}
