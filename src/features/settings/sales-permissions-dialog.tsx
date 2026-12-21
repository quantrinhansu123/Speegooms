"use client";

import { useEffect, useState } from "react";
import { hasSalesTeamRole, salesPermissionLabels, salesPermissionSections, type PublicUser, type SalesGrant, type SalesGrantHistory, type SalesLane, type SalesPermission } from "@speego/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { ApiError, api } from "@/lib/api";

type PermissionData = { grants: SalesGrant[]; revision: number; history: SalesGrantHistory[] };

const lanes = { vn: "Việt Nam", global: "Global" };
const scopes = { own: "Dữ liệu của mình", team: "Cả tuyến" };
const sameAction = (a: SalesGrant, b: SalesGrant) => a.lane === b.lane && a.action === b.action;

export function SalesPermissionsDialog({ account, close, onSaved }: { account: PublicUser; close: () => void; onSaved: () => void }) {
  const path = "/api/users/" + encodeURIComponent(account.id) + "/sales-permissions";
  const [data, setData] = useState<PermissionData>();
  const [grants, setGrants] = useState<SalesGrant[]>([]);
  const [lane, setLane] = useState<SalesLane>(() =>
    hasSalesTeamRole(account, "global") || (!hasSalesTeamRole(account, "vn") && account.role === "sale-global") ? "global" : "vn",
  );
  const inheritsTeamView = hasSalesTeamRole(account, lane);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<PermissionData>(path, { signal: controller.signal }).then((body) => {
      if (controller.signal.aborted) return;
      setData(body);
      setGrants(body.grants);
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      setError(err instanceof ApiError ? err.message : "Không tải được quyền Sale.");
      setLoadFailed(true);
    });
    return () => controller.abort();
  }, [path, reload]);

  const changed = data && (data.grants.length !== grants.length || grants.some((entry) =>
    !data.grants.some((before) => sameAction(entry, before) && before.scope === entry.scope),
  ));

  function update(action: SalesPermission, scope: string) {
    setGrants((rows) => {
      const other = rows.filter((grant) => grant.lane !== lane || grant.action !== action);
      return scope === "own" || scope === "team" ? [...other, { lane, action, scope }] : other;
    });
  }

  async function save() {
    if (!data || !changed || pending || conflict) return;
    setPending(true);
    setError(undefined);
    try {
      await api(path, { method: "PUT", body: JSON.stringify({ grants, revision: data.revision }) });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không lưu được quyền Sale.");
      setConflict(err instanceof ApiError && err.status === 409);
    } finally {
      setPending(false);
    }
  }

  function loadLatest() {
    setData(undefined);
    setConflict(false);
    setLoadFailed(false);
    setError(undefined);
    setReload((value) => value + 1);
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) close(); }}>
      <DialogContent showCloseButton={!pending} className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Phân quyền Sale · {account.name}</DialogTitle>
          <DialogDescription>Quyền theo vai trò đã có hiệu lực. Chị có thể chọn phạm vi khác cho từng thao tác hoặc chọn “Theo vai trò” để gỡ quyền gắn tay.</DialogDescription>
        </DialogHeader>
        {error && <InlineAlert>{error}</InlineAlert>}
        {(loadFailed || conflict) && <Button variant="outline" onClick={loadLatest}>Tải lại quyền</Button>}
        {!data && !loadFailed && <p role="status">Đang tải quyền…</p>}
        {data && (
          <>
            <div className="flex gap-2" aria-label="Tuyến Sale">
              {(Object.keys(lanes) as SalesLane[]).map((key) => (
                <Button key={key} variant={key === lane ? "default" : "outline"} aria-pressed={key === lane} onClick={() => setLane(key)}>{lanes[key]}</Button>
              ))}
            </div>
            <div className="max-h-[53vh] space-y-4 overflow-y-auto pr-2">
              {salesPermissionSections.map(({ label, actions }) => (
                <fieldset key={label} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2" disabled={pending || conflict}>
                  <legend className="px-1 text-sm font-medium">{label}</legend>
                  {actions.map(([action, verb]) => {
                    const grant = grants.find((entry) => entry.lane === lane && entry.action === action);
                    const standaloneCreate = action === "mess.create" || action === "lead.create";
                    return (
                      <label key={action} className="grid gap-1 text-sm">
                        {verb}
                        <NativeSelect value={grant?.scope ?? ""} onChange={(event) => update(action, event.target.value)}>
                          <option value="">{inheritsTeamView && action.endsWith(".view") ? "Theo vai trò · Xem cả tuyến" : "Theo vai trò"}</option>
                          <option value="own">{standaloneCreate ? "Cho phép" : scopes.own}</option>
                          {(!standaloneCreate || grant?.scope === "team") && <option value="team">{scopes.team}</option>}
                        </NativeSelect>
                      </label>
                    );
                  })}
                </fieldset>
              ))}
              <details className="rounded-md border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Lịch sử thay đổi gần đây</summary>
                {data.history.length === 0 && <p className="mt-2 text-muted-foreground">Chưa có thay đổi.</p>}
                <ul className="space-y-3">
                  {data.history.map((entry) => <HistoryEvent key={entry.revision} entry={entry} />)}
                </ul>
              </details>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={pending} onClick={close}>Đóng</Button>
              <Button disabled={pending || !changed || conflict} onClick={() => void save()}>{pending ? "Đang lưu…" : "Lưu quyền"}</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function HistoryEvent({ entry }: { entry: SalesGrantHistory }) {
  const removed = entry.previous.filter((previous) => !entry.current.some((item) => sameAction(item, previous)));
  const updated = entry.current.filter((current) => !entry.previous.some((item) => sameAction(item, current) && item.scope === current.scope));
  return (
    <li className="mt-2 border-t pt-2">
      <p className="font-medium">{entry.actorName} · {new Date(entry.changedAt).toLocaleString("vi-VN")}</p>
      {updated.map((item) => <p key={item.lane + item.action}>{lanes[item.lane]} · {salesPermissionLabels[item.action]} → {scopes[item.scope]}</p>)}
      {removed.map((item) => <p key={item.lane + item.action}>{lanes[item.lane]} · {salesPermissionLabels[item.action]} → Theo vai trò</p>)}
    </li>
  );
}
