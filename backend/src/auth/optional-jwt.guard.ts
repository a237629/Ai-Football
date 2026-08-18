import { Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
@Injectable() export class OptionalJwtGuard extends AuthGuard("jwt"){handleRequest<TUser=unknown>(_error:unknown,user:TUser){return user??null;}}
