import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AdminGuard } from "./admin.guard";
import { AdminConsoleService } from "./admin-console.service";

type Request={user:{userId:number;role:string}};
type QueryInput={page?:string;pageSize?:string;search?:string;plan?:string;status?:string;date?:string};
@Controller("api/admin") @UseGuards(AuthGuard("jwt"),AdminGuard)
export class AdminConsoleController{
 constructor(private readonly console:AdminConsoleService){}
 @Get("session") session(@Req() req:Request){return this.console.session(req.user.userId)}
 @Get("dashboard") dashboard(){return this.console.dashboard()}
 @Get("users") users(@Query() query:QueryInput){return this.console.users(this.input(query))}
 @Get("memberships") memberships(@Query() query:QueryInput){return this.console.memberships(this.input(query))}
 @Get("orders") orders(@Query() query:QueryInput){return this.console.orders(this.input(query))}
 @Get("refunds") refunds(@Query() query:QueryInput){return this.console.refunds(this.input(query))}
 @Get("audit") audit(@Query() query:QueryInput){return this.console.audit(this.input(query))}
 private input(query:QueryInput){return{...query,page:Number(query.page),pageSize:Number(query.pageSize)}}
}
