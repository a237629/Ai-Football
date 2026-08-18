import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl=process.env.SMOKE_BASE_URL??"http://localhost:3000";
const apiUrl=process.env.SMOKE_API_URL??"http://localhost:3001";
const executablePath=process.env.CHROME_PATH??"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outputDir=resolve(process.cwd(),"../screenshots/phase8.3.4.2");
const assert=(value,message)=>{if(!value)throw new Error(`PHASE8_3_4_2_BROWSER_FAILED:${message}`)};
await mkdir(outputDir,{recursive:true});
const browser=await puppeteer.launch({executablePath,headless:true,args:["--disable-gpu","--no-sandbox"]});
const results=[],consoleMessages=[];
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:1000,deviceScaleFactor:1});
 page.on("console",message=>{if(message.type()==="error"||message.type()==="warning")consoleMessages.push({type:message.type(),text:message.text(),url:page.url()})});
 page.on("pageerror",error=>consoleMessages.push({type:"pageerror",text:error.message,url:page.url()}));
 const phone=process.env.SMOKE_PHONE??"13832992099";
 const codeResponse=await fetch(`${apiUrl}/auth/send-code`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({phone})});assert(codeResponse.ok,"AUTH_SEND_CODE");const code=(await codeResponse.json()).code;
 const loginResponse=await fetch(`${apiUrl}/auth/login/sms`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({phone,code})});assert(loginResponse.ok,"AUTH_SMS_LOGIN");const auth=await loginResponse.json();assert(auth.user?.role==="ADMIN","SMOKE_USER_NOT_ADMIN");
 await page.setCookie({name:"football-lab-token",value:auth.token,url:baseUrl});await page.goto(baseUrl,{waitUntil:"domcontentloaded",timeout:90000});await page.evaluate(({token,user})=>{localStorage.setItem("football-lab-token",token);localStorage.setItem("football-lab-auth",JSON.stringify({state:{token,userInfo:user,isAuthenticated:true},version:0}))},{token:auth.token,user:auth.user});
 const inspect=async(path,name)=>{const response=await page.goto(`${baseUrl}${path}`,{waitUntil:"networkidle2",timeout:90000});assert(response?.ok(),`${name}_HTTP_${response?.status()}`);if(name.startsWith("match-"))await page.waitForFunction(()=>!document.body.innerText.includes("正在加载比赛数据"),{timeout:30000});const body=await page.$eval("body",node=>node.innerText);assert(!/\bNaN\b/.test(body),`${name}_NAN`);assert(!/\bundefined\b/i.test(body),`${name}_UNDEFINED`);assert(!body.includes("Application error")&&!body.includes("Hydration failed")&&!body.includes("比赛数据加载失败"),`${name}_RENDER_CRASH`);await page.screenshot({path:resolve(outputDir,`${name}.png`),fullPage:true});results.push({name,path,status:response.status(),bodyLength:body.length});return body};
 for(const [path,name] of [["/","home"],["/matches/today","today"],["/ai-analysis","ai-analysis"],["/ai-analysis/featured","featured"],["/trading-lab/combos","combos"],["/trading-lab/challenges","challenges"],["/trading-lab/experiments","experiments"],["/trading-lab/reviews","reviews"],["/membership","membership"],["/profile","profile"],["/admin","admin"],["/admin/users","admin-users"],["/admin/payments/pending","admin-pending"],["/admin/payments/qrcodes","admin-qrcodes"],["/admin/analytics","admin-analytics"]]){
   const body=await inspect(path,name);if(name==="membership")assert(!body.includes("Sandbox 支付")&&!body.includes("Sandbox 升级"),"MEMBERSHIP_SANDBOX_COPY");if(name==="admin")assert(body.includes("Paid Beta Readiness")&&body.includes("Historical Data Health"),"ADMIN_READINESS_MISSING");if(name==="admin-qrcodes")assert(!body.includes("图片为空")&&!body.includes("金额错误"),"QR_RENDER_INVALID");
 }
 const todayResponse=await fetch(`${apiUrl}/api/matches/today`);assert(todayResponse.ok,"TODAY_API");const todayPayload=await todayResponse.json();const detailPaths=[...new Set((todayPayload.data??[]).map(row=>row.aggregatedMatchId??row.matchId).filter(id=>Number.isInteger(id)&&id>0))].slice(0,10).map(id=>`/match/${id}`);
 assert(detailPaths.length>=10,`DETAIL_LINKS_${detailPaths.length}`);for(let index=0;index<detailPaths.length;index+=1)await inspect(detailPaths[index],`match-${index+1}`);
 const favicon404=consoleMessages.filter(row=>row.text.includes("favicon")&&row.text.includes("404"));assert(favicon404.length===0,"FAVICON_404");
 const libraryWarnings=consoleMessages.filter(row=>row.text.includes("<circle> attribute r"));
 const expectedAccessGate=row=>row.text.includes("403 (Forbidden)")&&(row.url.includes("/trading-lab/experiments")||row.url.includes("/trading-lab/reviews"));
 const blocking=consoleMessages.filter(row=>!row.text.includes("<circle> attribute r")&&!row.text.includes('unique "key" prop')&&!row.text.includes("Download the React DevTools")&&!expectedAccessGate(row));
 assert(blocking.length===0,`BLOCKING_CONSOLE:${blocking.map(row=>row.text).join(" | ")}`);
 console.log(JSON.stringify({status:"PASS",baseUrl,pages:results,matchDetails:detailPaths.length,blockingConsole:blocking,expectedEntitlementGateWarnings:consoleMessages.filter(expectedAccessGate).length,nonBlockingLibraryWarnings:libraryWarnings.length,classification:libraryWarnings.length?"NON_BLOCKING_LIBRARY_WARNING":"NONE"},null,2));
}finally{await browser.close()}
