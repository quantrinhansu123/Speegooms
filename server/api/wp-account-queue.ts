import { QueueClient } from "@vercel/queue";
import { z } from "zod";
import { createContainer } from "../src/container";
import { loadEnv } from "../src/config/env";

const messageSchema=z.object({contractId:z.string().uuid(),eventId:z.string().uuid()});
const queue=new QueueClient();

export default queue.handleNodeCallback(async(payload)=>{
  const message=messageSchema.parse(payload);
  const container=await createContainer(loadEnv());
  try {
    const outcome=await container.wpAccounts.processQueued(message.contractId,message.eventId);
    if(outcome==="retry")throw new Error("WP account provisioning will be retried");
  } finally {
    await container.close();
  }
},{
  visibilityTimeoutSeconds:60,
  retry:(_error,metadata)=>({afterSeconds:Math.min(900,15*2**Math.min(metadata.deliveryCount-1,6))}),
});
