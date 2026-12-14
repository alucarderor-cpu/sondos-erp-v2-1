import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { appRoles, permissions, profiles, rolePermissions, userPermissionOverrides, userRoles } from '../db/schema.ts';
import { ensureSeeded } from '../db/seed.ts';
import type { RoleCode } from '../shared/rbac.ts';

export interface AuthContextUser {
  uid: string;
  email: string;
  fullName: string;
  profileId: number;
  actualRole: RoleCode;
  effectiveRole: RoleCode;
  effectiveRoleNameAr: string;
  permissions: string[];
  isPreviewing: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  authContext?: AuthContextUser;
}

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  ...(process.env.ADMIN_EMAILS || '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean),
  'alucarderor@gmail.com',
]);

const VALID_ROLES = new Set<string>([
  'admin',
  'factory_manager',
  'production_manager',
  'shift_supervisor',
  'cutting_operator',
  'warehouse_manager',
  'hr_manager',
  'viewer',
]);

async function syncUserProfileAndRole(decoded: DecodedIdToken, previewHeader?: string): Promise<AuthContextUser> {
  await ensureSeeded();

  const email = decoded.email || `${decoded.uid}@user.local`;
  const displayName = decoded.name || email.split('@')[0] || 'مستخدم النظام';

  const upserted = await db
    .insert(profiles)
    .values({
      uid: decoded.uid,
      email,
      fullName: displayName,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: profiles.uid,
      set: {
        email,
        updatedAt: new Date(),
      },
    })
    .returning();

  const profile = upserted[0]!;
  if (!profile.isActive) {
    const inactiveError = new Error('ACCOUNT_INACTIVE');
    inactiveError.name = 'AccountInactiveError';
    throw inactiveError;
  }

  // Check if user has a role assigned
  const existingUserRoles = await db
    .select({
      roleId: appRoles.id,
      roleCode: appRoles.code,
      roleNameAr: appRoles.nameAr,
    })
    .from(userRoles)
    .innerJoin(appRoles, eq(userRoles.roleId, appRoles.id))
    .where(eq(userRoles.profileId, profile.id));

  let actualRole: RoleCode = 'viewer';
  let actualRoleNameAr = 'مراقب (للقراءة فقط)';
  let actualRoleId: number | null = null;

  if (existingUserRoles.length > 0) {
    actualRole = existingUserRoles[0]!.roleCode as RoleCode;
    actualRoleNameAr = existingUserRoles[0]!.roleNameAr;
    actualRoleId = existingUserRoles[0]!.roleId;
  } else {
    // Only explicitly designated, verified email addresses receive bootstrap admin.
    // Never grant administrator access based on sign-in order.
    const isDesignatedAdmin = Boolean(decoded.email_verified) && BOOTSTRAP_ADMIN_EMAILS.has(email.trim().toLowerCase());
    const targetCode: RoleCode = isDesignatedAdmin ? 'admin' : 'viewer';

    const roleRows = await db.select().from(appRoles).where(eq(appRoles.code, targetCode));
    if (roleRows[0]) {
      await db.insert(userRoles).values({
        profileId: profile.id,
        roleId: roleRows[0].id,
        assignedByUid: 'system-bootstrap',
      });
      actualRole = roleRows[0].code as RoleCode;
      actualRoleNameAr = roleRows[0].nameAr;
      actualRoleId = roleRows[0].id;
    }
  }

  let effectiveRole: RoleCode = actualRole;
  let effectiveRoleNameAr = actualRoleNameAr;
  let isPreviewing = false;

  if (actualRole === 'admin' && previewHeader && VALID_ROLES.has(previewHeader) && previewHeader !== actualRole) {
    effectiveRole = previewHeader as RoleCode;
    isPreviewing = true;
    const previewRoleRows = await db.select().from(appRoles).where(eq(appRoles.code, effectiveRole));
    if (previewRoleRows[0]) {
      effectiveRoleNameAr = previewRoleRows[0].nameAr;
      actualRoleId = previewRoleRows[0].id;
    }
  }

  let effectivePerms: string[] = [];
  if (actualRoleId) {
    const dbPerms = await db
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, actualRoleId));
    effectivePerms = dbPerms.map((p) => p.code);
  }

  // Non-admin users start with read-only access. Write permissions are granted only
  // through an explicit per-user allow override from the existing Users & Roles screen.
  // Admin remains the superuser; role-preview intentionally tests the selected role.
  if (!isPreviewing && actualRole !== 'admin') {
    effectivePerms = effectivePerms.filter((code) => code.endsWith('.view'));
    const overrides = await db
      .select({ code: permissions.code, effect: userPermissionOverrides.effect })
      .from(userPermissionOverrides)
      .innerJoin(permissions, eq(userPermissionOverrides.permissionId, permissions.id))
      .where(eq(userPermissionOverrides.profileId, profile.id));
    const effectiveSet = new Set(effectivePerms);
    for (const override of overrides) {
      // User-management is a system-administrator capability and must never be delegated.
      if (override.code === 'users.manage') continue;
      if (override.effect === 'allow') effectiveSet.add(override.code);
      else if (override.effect === 'deny') effectiveSet.delete(override.code);
    }
    effectivePerms = [...effectiveSet];
  }

  return {
    uid: decoded.uid,
    email,
    fullName: profile.fullName,
    profileId: profile.id,
    actualRole,
    effectiveRole,
    effectiveRoleNameAr,
    permissions: effectivePerms,
    isPreviewing,
  };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول أولًا' });
  }

  const token = authHeader.split('Bearer ')[1];
  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'غير مصرح: جلسة الدخول منتهية أو غير صالحة' });
  }

  try {
    req.firebaseUser = decodedToken;
    const previewHeader = typeof req.headers['x-preview-role'] === 'string' ? req.headers['x-preview-role'] : undefined;
    req.authContext = await syncUserProfileAndRole(decodedToken, previewHeader);
    next();
  } catch (error) {
    const pgCode = (error as { code?: string })?.code;
    if ((error as Error)?.name === 'AccountInactiveError') {
      return res.status(403).json({ error: 'هذا الحساب موقوف. تواصل مع مدير النظام.' });
    }
    console.error('Database error during auth sync:', error);
    if (pgCode === '42P01') {
      return res.status(500).json({
        error: 'جداول قاعدة البيانات غير مهيأة بعد. يرجى تشغيل أمر دفع المخطط (npx drizzle-kit push) على قاعدة البيانات.',
      });
    }
    return res.status(500).json({
      error: 'تعذر الاتصال بقاعدة البيانات. تأكد من صحة رابط الاتصال DATABASE_URL وإعدادات الوصول الشبكي.',
    });
  }
};

export const requirePermission = (permissionCode: string) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const ctx = req.authContext;
    if (!ctx) {
      return res.status(401).json({ error: 'غير مصرح' });
    }
    if (permissionCode === 'users.manage' && ctx.actualRole !== 'admin') {
      return res.status(403).json({
        error: 'إدارة المستخدمين والأدوار والصلاحيات متاحة لمدير النظام فقط',
        requiredPermission: permissionCode,
      });
    }
    if (!ctx.permissions.includes(permissionCode)) {
      return res.status(403).json({
        error: `ليس لديك صلاحية تنفيذ هذا الإجراء (${permissionCode})`,
        requiredPermission: permissionCode,
      });
    }
    next();
  };
};
