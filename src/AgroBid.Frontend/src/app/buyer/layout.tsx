"use client";

import React from "react";
import { RoleGuard } from "@/components/RoleGuard";

export default function BuyerPortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RoleGuard allowedRoles={["Buyer"]}>{children}</RoleGuard>;
}
