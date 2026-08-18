import { PrismaClient } from "@prisma/client";

const prisma=new PrismaClient();
async function main(){
 const phone=process.argv.find(value=>value.startsWith("--phone="))?.slice(8)??process.env.ADMIN_BOOTSTRAP_PHONE;
 if(!phone||!/^1\d{10}$/.test(phone))throw new Error("Usage: npm run admin:promote -- --phone=13800138000 (or set ADMIN_BOOTSTRAP_PHONE)");
 const user=await prisma.user.findUnique({where:{phone},select:{id:true,username:true,phone:true,role:true,status:true}});
 if(!user)throw new Error("ADMIN_BOOTSTRAP_USER_NOT_FOUND: register the user normally first");
 if(user.status!=="ACTIVE")throw new Error("ADMIN_BOOTSTRAP_USER_NOT_ACTIVE");
 if(user.role==="ADMIN"){console.log(JSON.stringify({...user,idempotent:true}));return}
 const updated=await prisma.user.update({where:{id:user.id},data:{role:"ADMIN"},select:{id:true,username:true,phone:true,role:true,status:true}});
 console.log(JSON.stringify({...updated,idempotent:false}));
}
main().finally(()=>prisma.$disconnect());
