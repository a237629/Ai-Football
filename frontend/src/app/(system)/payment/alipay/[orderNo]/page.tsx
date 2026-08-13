import { AlipayManualPaymentPage } from "@/components/payment/AlipayManualPaymentPage";
export default async function Page({params}:{params:Promise<{orderNo:string}>}){const{orderNo}=await params;return <AlipayManualPaymentPage orderNo={orderNo}/>}
