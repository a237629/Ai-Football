import "dotenv/config";
import {ConfigService} from "@nestjs/config";
import {PrismaService} from "../src/prisma/prisma.service";
import {PaidBetaConfigService} from "../src/modules/commercial/paid-beta-config.service";
import {PaidBetaCapacityService} from "../src/modules/commercial/paid-beta-capacity.service";
import {BetaOperationalHealthService} from "../src/modules/commercial/beta-operational-health.service";
import {BetaOperationsService} from "../src/modules/commercial/beta-operations.service";

async function main(){const prisma=new PrismaService();await prisma.$connect();try{const config=new PaidBetaConfigService(new ConfigService()),capacity=new PaidBetaCapacityService(prisma,config),service=new BetaOperationsService(prisma,capacity,new BetaOperationalHealthService());console.log(JSON.stringify(await service.snapshot(true),null,2));}finally{await prisma.$disconnect();}}
void main();
