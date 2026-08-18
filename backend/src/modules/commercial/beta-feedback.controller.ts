import { Body, Controller, Post, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { BetaOperationsService } from "./beta-operations.service";

@Controller("api/beta/feedback") @UseGuards(AuthGuard("jwt"))
export class BetaFeedbackController{
 constructor(private readonly operations:BetaOperationsService){}
 @Post() create(@Req() req:{user:{userId:number}},@Body() body:{category?:string;message?:string;page?:string}){return this.operations.createFeedback(req.user.userId,body)}
}
