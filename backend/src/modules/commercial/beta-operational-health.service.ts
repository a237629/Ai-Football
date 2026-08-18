import { Injectable } from "@nestjs/common";

export type OperationalIssue={type:string;severity:"INFO"|"WARNING"|"CRITICAL";title:string;message:string;details?:Record<string,unknown>};
export type OperationalSignals={capacity:{current:number;max:number};sms:{recentSendFailures:number;recentSendTotal:number;consecutiveSendFailures:number};queue:{over30m:number;over60m:number};membership:{activationMismatch:number;sourceMismatch:number;expiredEntitled:number};http:{recentCount:number;recent5xx:number;critical5xx:number};config:{mismatches:string[]};databaseUp:boolean;productionQrHealthy:boolean};

@Injectable()
export class BetaOperationalHealthService{
 evaluate(s:OperationalSignals){
  const issues:OperationalIssue[]=[];
  const add=(type:string,severity:OperationalIssue["severity"],title:string,message:string,details?:Record<string,unknown>)=>issues.push({type,severity,title,message,details});
  if(!s.databaseUp)add("DATABASE_UNHEALTHY","CRITICAL","数据库不可用","建议暂停新增 Paid Beta 购买并检查数据库连接。");
  if(!s.productionQrHealthy)add("PAYMENT_CONFIRM_ERROR","CRITICAL","生产收款码异常","PRO 或 PRO+ 缺少唯一 ACTIVE 生产收款码。");
  if(s.capacity.current>s.capacity.max)add("BETA_CAPACITY_INVALID","CRITICAL","Beta 容量不变量被破坏","当前人数超过容量上限。",s.capacity);
  else if(s.capacity.current===s.capacity.max)add("BETA_CAPACITY_FULL","WARNING","Beta 容量已满","暂停新增用户，现有会员与待处理订单保持不变。",s.capacity);
  else if(s.capacity.max>0&&s.capacity.current/s.capacity.max>=.8)add("BETA_CAPACITY_NEAR_FULL","WARNING","Beta 容量接近上限","请关注剩余名额。",s.capacity);
  if(s.sms.consecutiveSendFailures>=5)add("SMS_CONSECUTIVE_FAILURE","CRITICAL","短信连续失败","建议暂停新增用户并检查短信服务。",s.sms);
  else if(s.sms.recentSendTotal>0&&s.sms.recentSendFailures/s.sms.recentSendTotal>=.2)add("SMS_HIGH_FAILURE","WARNING","短信失败率偏高","最近 20 次真实发送失败比例达到 20%。",s.sms);
  if(s.queue.over60m>0)add("PAYMENT_QUEUE_DELAY","CRITICAL","人工付款队列超时","存在等待至少 60 分钟的订单，需要运营立即处理。",s.queue);
  else if(s.queue.over30m>0)add("PAYMENT_QUEUE_DELAY","WARNING","人工付款队列延迟","存在等待至少 30 分钟的订单。",s.queue);
  if(s.membership.activationMismatch>0)add("MEMBERSHIP_ACTIVATION_MISMATCH","CRITICAL","付款后会员未生效","存在已确认生产订单但有效会员仍为 FREE 的用户。",s.membership);
  if(s.membership.sourceMismatch>0||s.membership.expiredEntitled>0)add("MEMBERSHIP_SOURCE_MISMATCH","CRITICAL","会员来源或到期状态异常","请人工核对会员来源及过期权益。",s.membership);
  if(s.http.critical5xx>0)add("HTTP_5XX_SPIKE","CRITICAL","关键接口出现 5xx","登录或支付关键链路出现服务端错误。",s.http);
  else if(s.http.recentCount>=20&&s.http.recent5xx/s.http.recentCount>=.05)add("HTTP_5XX_SPIKE","WARNING","HTTP 5xx 比例偏高","最近请求的服务端错误比例达到 5%。",s.http);
  if(s.config.mismatches.length)add("CONFIG_MISMATCH","CRITICAL","生产配置不符合不变量","仅提示人工检查环境配置并按流程重启，系统不会自动修改。",{mismatches:s.config.mismatches});
  const level=issues.some(i=>i.severity==="CRITICAL")?"RED":issues.some(i=>i.severity==="WARNING")?"YELLOW":"GREEN";
  return{level,issues,recommendation:level==="RED"?"建议暂停新的付费 Beta 购买并检查系统；不会自动关闭 Beta。":null};
 }
}
