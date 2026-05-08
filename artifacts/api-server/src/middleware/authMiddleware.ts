import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export const JWT_SECRET = process.env["JWT_SECRET"] ?? "cuartoarte-secret-key-dev";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: string;
  /** Present en JWT desde login; tokens viejos pueden no traerla */
  approvalStatus?: string | null;
  clientId?: number | null;
  musicianId?: number | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers["authorization"];
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Token requerido" });
    return;
  }
  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET) as AuthUser;
    const roleNorm = String(payload.role ?? "").toLowerCase().trim();
    req.user = {
      ...payload,
      role: roleNorm || payload.role,
    };
    console.log("[requireAuth]", {
      path: req.path,
      method: req.method,
      userId: req.user.id,
      role: req.user.role,
      approvalStatus: req.user.approvalStatus ?? "(no en token — vuelve a iniciar sesión)",
    });
    next();
  } catch {
    res.status(401).json({ error: "Token inválido o expirado" });
  }
}

export function requireRole(...roles: string[]) {
  const allowed = roles.map((r) => r.toLowerCase().trim());
  return (req: Request, res: Response, next: NextFunction) => {
    const got = String(req.user?.role ?? "").toLowerCase().trim();
    if (!req.user || !allowed.includes(got)) {
      console.log("[requireRole denied]", {
        path: req.path,
        requiredRoles: allowed,
        tokenRole: got,
        approvalStatus: req.user?.approvalStatus,
      });
      res.status(403).json({ error: "Sin permisos" });
      return;
    }
    next();
  };
}
