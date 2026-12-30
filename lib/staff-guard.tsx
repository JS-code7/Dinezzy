import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AccessRestricted } from "@/components/admin/access-restricted";
import { ROLE_LABELS, defaultLandingForRole, getCurrentStaff } from "@/lib/staff-auth";
import { roleHasPermission, type Permission } from "@/services/rbac";

export async function guardAdminPage(
  permission: Permission,
  areaLabel: string,
  nextPath: string,
  renderAllowed: () => ReactNode | Promise<ReactNode>,
): Promise<ReactNode> {
  const staff = await getCurrentStaff();
  if (!staff) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  if (!roleHasPermission(staff.role, permission)) {
    return (
      <AccessRestricted
        roleLabel={ROLE_LABELS[staff.role]}
        requiredArea={areaLabel}
        homeHref={defaultLandingForRole(staff.role)}
      />
    );
  }
  return await renderAllowed();
}
