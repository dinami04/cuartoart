import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db, usersTable, clientsTable, musiciansTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { JWT_SECRET, requireAuth, requireRole } from "../middleware/authMiddleware";

const router = Router();

// POST /auth/login
router.post("/auth/login", async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const normalizedEmail =
    typeof email === "string" ? email.trim().toLowerCase() : "";

  if (!normalizedEmail || !password) {
    req.log.warn(
      { reason: "MISSING_CREDENTIALS", hasEmail: Boolean(normalizedEmail) },
      "POST /auth/login rejected",
    );
    res.status(400).json({ error: "Email y contraseña requeridos" }); return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.email, normalizedEmail));
  if (!user) {
    req.log.warn({ reason: "USER_NOT_FOUND", email: normalizedEmail }, "POST /auth/login rejected");
    res.status(401).json({ error: "Credenciales incorrectas" }); return;
  }

  const approvalRaw = user.approvalStatus ?? "";
  const approval = String(approvalRaw).toLowerCase().trim();
  const roleNorm = String(user.role ?? "").toLowerCase().trim();

  console.log("[login] usuario encontrado en DB", {
    email: normalizedEmail,
    userId: user.id,
    dbRole: user.role,
    dbApprovalStatus: user.approvalStatus,
  });

  // Solo músicos (u otros no-cliente) quedan bloqueados en "pending". Clientes nuevos deben ser "active";
  // si por datos viejos vienen como pending, no les cortamos el login.
  if (approval === "pending" && roleNorm !== "client") {
    req.log.warn(
      {
        reason: "PENDING_APPROVAL",
        email: normalizedEmail,
        userId: user.id,
        role: user.role,
        approvalStatus: user.approvalStatus,
      },
      "POST /auth/login rejected",
    );
    res.status(403).json({ error: "Tu cuenta está pendiente de aprobación por el administrador. Te avisarán cuando esté lista." }); return;
  }

  if (approval === "rejected") {
    req.log.warn(
      { reason: "REJECTED_ACCOUNT", email: normalizedEmail, userId: user.id, role: user.role },
      "POST /auth/login rejected",
    );
    res.status(403).json({ error: "Tu solicitud de registro fue rechazada. Contacta al administrador si crees que es un error." }); return;
  }

  // Contraseña: debe llegar tal cual desde el cliente (sensible a mayúsculas). No usar trim/toLowerCase.
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    req.log.warn(
      {
        reason: "INVALID_PASSWORD",
        email: normalizedEmail,
        userId: user.id,
        role: user.role,
        approvalStatus: user.approvalStatus,
      },
      "POST /auth/login rejected",
    );
    res.status(401).json({ error: "Credenciales incorrectas" }); return;
  }

  const roleRaw = String(user.role ?? "").toLowerCase().trim();
  const role =
    roleRaw === "admin" ? "admin" :
    roleRaw === "musician" ? "musician" :
    roleRaw === "client" ? "client" :
    user.role;

  if (roleRaw !== "admin" && roleRaw !== "musician" && roleRaw !== "client") {
    req.log.warn(
      { reason: "UNUSUAL_ROLE", email: normalizedEmail, userId: user.id, roleInDb: user.role },
      "POST /auth/login: role not normalized, returning DB value",
    );
  }

  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role,
    approvalStatus: user.approvalStatus,
    clientId: user.clientId,
    musicianId: user.musicianId,
  };
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "30d" });
  console.log("[login] OK", {
    userId: user.id,
    role,
    approvalStatus: user.approvalStatus,
  });
  res.json({ token, user: payload });
});

// POST /auth/register — clients auto-approved; musicians need admin approval
router.post("/auth/register", async (req, res) => {
  try {
    const { email, password, name, role, phone, instruments, specialty } = req.body as {
      email: string; password: string; name: string; role: "client" | "musician";
      phone?: string; instruments?: string; specialty?: string;
    };
    if (!email || !password || !name || !role) {
      res.status(400).json({ error: "Email, contraseña, nombre y rol son requeridos" }); return;
    }
    if (!["client", "musician"].includes(role)) {
      res.status(400).json({ error: "Rol inválido (client o musician)" }); return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" }); return;
    }
    const [existing] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase()));
    if (existing) { res.status(409).json({ error: "Ya existe una cuenta con ese email" }); return; }

    const hash = await bcrypt.hash(password, 10);
    const approvalStatus = role === "client" ? "active" : "pending";
    let clientId: number | null = null;
    let musicianId: number | null = null;

    if (role === "client") {
      if (!phone) { res.status(400).json({ error: "El teléfono es requerido para clientes" }); return; }
      const [client] = await db.insert(clientsTable).values({ name, phone, email: email.toLowerCase() }).returning();
      clientId = client!.id;
    } else {
      if (!phone || !instruments) { res.status(400).json({ error: "Teléfono e instrumentos requeridos para músicos" }); return; }
      const [musician] = await db.insert(musiciansTable).values({ name, phone, email: email.toLowerCase(), instruments, specialty: specialty ?? null }).returning();
      musicianId = musician!.id;
    }

    const [newUser] = await db.insert(usersTable).values({
      email: email.toLowerCase(), passwordHash: hash, name, role, approvalStatus, clientId, musicianId,
    }).returning();

    if (role === "client") {
      const payload = {
        id: newUser!.id,
        email: newUser!.email,
        name: newUser!.name,
        role: newUser!.role,
        approvalStatus: newUser!.approvalStatus,
        clientId,
        musicianId,
      };
      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "30d" });
      res.status(201).json({ token, user: payload, message: "Cuenta creada exitosamente" });
    } else {
      res.status(201).json({ message: "Solicitud enviada. El administrador revisará tu cuenta y te contactará cuando esté aprobada." });
    }
  } catch (err) {
    req.log.error({ err }, "Error en registro");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /auth/pending-users — admin: list users pending approval
router.get("/auth/pending-users", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const pending = await db
      .select()
      .from(usersTable)
      .where(sql`lower(trim(coalesce(${usersTable.approvalStatus}, ''))) = 'pending'`);
    res.json(pending.map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role, musicianId: u.musicianId, createdAt: u.createdAt.toISOString() })));
  } catch (err) {
    req.log.error({ err }, "Error fetching pending users");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PATCH /auth/approve/:id — admin: approve or reject a pending user
router.patch("/auth/approve/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) {
      req.log.warn({ rawId: req.params.id }, "PATCH /auth/approve invalid id");
      res.status(400).json({ error: "ID inválido" }); return;
    }
    const { action } = req.body as { action?: string };
    if (!["approve", "reject"].includes(action ?? "")) {
      res.status(400).json({ error: "Acción inválida (approve|reject)" }); return;
    }
    console.log("[approve/reject]", {
      targetUserId: id,
      action,
      adminUserId: req.user?.id,
      adminRole: req.user?.role,
    });
    const newStatus = action === "approve" ? "active" : "rejected";
    const [updatedUser] = await db.update(usersTable).set({ approvalStatus: newStatus }).where(eq(usersTable.id, id)).returning();
    if (!updatedUser) {
      req.log.warn({ id }, "PATCH /auth/approve user not found");
      res.status(404).json({ error: "Usuario no encontrado" }); return;
    }
    res.json({ id: updatedUser.id, email: updatedUser.email, name: updatedUser.name, approvalStatus: updatedUser.approvalStatus });
  } catch (err) {
    req.log.error({ err }, "Error approving user");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /auth/reset-password — reset password by email (no email verification for simplicity)
router.post("/auth/reset-password", async (req, res) => {
  req.log.info("POST /api/auth/reset-password request received");
  try {
    const { email, newPassword } = req.body as { email?: string; newPassword?: string };
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";

    if (!normalizedEmail || !newPassword) {
      req.log.warn({ reason: "MISSING_FIELDS", hasEmail: Boolean(normalizedEmail) }, "POST /api/auth/reset-password rejected");
      res.status(400).json({ error: "Email y nueva contraseña requeridos" }); return;
    }
    if (newPassword.length < 6) {
      req.log.warn({ reason: "PASSWORD_TOO_SHORT", email: normalizedEmail }, "POST /api/auth/reset-password rejected");
      res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" }); return;
    }
    const [user] = await db.select().from(usersTable).where(eq(usersTable.email, normalizedEmail));
    if (!user) {
      req.log.warn({ reason: "USER_NOT_FOUND", email: normalizedEmail }, "POST /api/auth/reset-password rejected");
      res.status(404).json({ error: "No existe una cuenta con ese email" }); return;
    }
    if (user.role === "admin") {
      req.log.warn({ reason: "ADMIN_NOT_ALLOWED", email: normalizedEmail, userId: user.id }, "POST /api/auth/reset-password rejected");
      res.status(403).json({ error: "No puedes restablecer la contraseña de este tipo de cuenta desde aquí. Contacta al administrador." }); return;
    }
    // newPassword: no normalizar (mayúsculas/minúsculas importan).
    const hash = await bcrypt.hash(newPassword, 10);
    await db.update(usersTable).set({ passwordHash: hash }).where(eq(usersTable.id, user.id));
    req.log.info({ email: normalizedEmail, userId: user.id, role: user.role }, "POST /api/auth/reset-password success");
    res.json({ message: "Contraseña actualizada exitosamente. Ya puedes iniciar sesión." });
  } catch (err) {
    req.log.error({ err }, "Error resetting password");
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /auth/me
router.get("/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
