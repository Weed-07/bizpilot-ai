import type { Metadata } from "next";
import { Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import { listPlatformUsers } from "@/lib/platform/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Users · Platform admin" };

export default async function AdminUsersPage() {
  const admin = await requirePlatformAdmin();
  const users = await listPlatformUsers(admin.id);
  const adminCount = users.filter((user) => user.isPlatformAdmin).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Platform admin</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Registered users
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          {users.length} user{users.length === 1 ? "" : "s"} registered, including {adminCount} platform
          admin{adminCount === 1 ? "" : "s"}. Platform admin access is read-only from the app and must be
          changed with the SQL bootstrap script.
        </p>
      </div>

      {users.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" className="h-5 w-5" />}
          title="No users yet"
          description="Registered accounts will appear here."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">User</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Verified</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Businesses</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Access</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-navy-900">{user.fullName}</p>
                        <p className="text-xs text-slate-500">{user.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {user.emailVerified ? "Verified" : "Pending"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{user.businessCount}</td>
                      <td className="px-4 py-3">
                        {user.isPlatformAdmin ? (
                          <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                            Platform admin
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Standard</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-500">
                        {formatDate(user.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
