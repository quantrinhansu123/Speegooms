import type { RequestHandler } from "express";
import { canViewQuoteOriginalPrice, salesGrantFor, type SalesPermission } from "@speego/shared";
import { requireAnyPermission } from "./authorize";
import type { Permission } from "../config/permissions";
import { crmActor } from "../lib/crm-actor";
import { AppError } from "../lib/errors";

export function requireSalesPermission(action: SalesPermission, ...fallback: Permission[]): RequestHandler {
  return (req, res, next) => {
    const raw = req.query.lane;
    const lane = Array.isArray(raw) ? raw[0] : raw;
    const actor = crmActor.getStore();
    const scope = actor && (lane === "vn" || lane === "global") ? salesGrantFor(actor, lane, action) : undefined;
    if (actor && scope && (lane === "vn" || lane === "global")) {
      if (action.startsWith("contract.") && !canViewQuoteOriginalPrice(actor.role)) {
        const json = res.json;
        res.json = (body: { contract?: object; contracts?: object[] }) => {
          const saleFields = ({ directCosts: _costs, agentCost: _agent, ...contract }: { directCosts?: unknown; agentCost?: unknown }) => contract;
          if (body?.contract) return json.call(res, { ...body, contract: saleFields(body.contract) });
          if (body?.contracts) return json.call(res, { ...body, contracts: body.contracts.map(saleFields) });
          return json.call(res, body);
        };
      }
      return crmActor.run({ ...actor, salesAccess: { lane, action, scope } }, next);
    }
    if (fallback.length) return requireAnyPermission(fallback)(req, res, next);
    next(new AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện"));
  };
}
