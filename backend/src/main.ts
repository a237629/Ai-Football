import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { join } from "node:path";
import { BetaOperationsService } from "./modules/commercial/beta-operations.service";
import { validateProductionEnvironment } from "./common/production-environment";

async function bootstrap() {
  validateProductionEnvironment();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set("trust proxy", 1);
  app.useBodyParser("json", { limit: "6mb" });
  app.useStaticAssets(join(process.cwd(), "public"), { prefix: "/" });
  const allowedOrigins = (process.env.FRONTEND_URLS ?? "http://localhost:3000,http://localhost:3002").split(",");
  app.enableCors({ origin: allowedOrigins });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const operations = app.get(BetaOperationsService);
  app.use((req: { method: string; originalUrl?: string; url: string; headers: Record<string,string|undefined> }, res: { statusCode: number; once: (event:string, cb:()=>void)=>void }, next:()=>void) => {
    res.once("finish",()=>{if(req.headers["x-kicklens-canary"]!=="true")void operations.recordHttp(req.method,req.originalUrl||req.url,res.statusCode);});
    next();
  });
  await app.listen(process.env.PORT ?? 3001);
}

void bootstrap();
