import React from "react";
import { LiveBiddingRoom } from "@/components/LiveBiddingRoom";

export default async function AuctionSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <LiveBiddingRoom sessionId={sessionId} />;
}
