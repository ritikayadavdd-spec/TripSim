import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  authenticateUser,
  issueSessionToken,
  registerUser,
  revokeSessionToken,
  verifySessionToken,
  type PublicUser,
} from '../lib/authStore.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authJti?: string;
  authExp?: number;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  return match && match[1] ? match[1] : null;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Your session has expired or is invalid. Please sign in again.' });
    return;
  }
  req.authUser = verified.user;
  req.authJti = verified.jti;
  req.authExp = verified.exp;
  next();
}

function validateUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 80) return null;
  if (!/^[a-zA-Z0-9._@+\-]+$/.test(trimmed)) return null;
  return trimmed;
}

function validatePassword(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 8 || raw.length > 128) return null;
  return raw;
}

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/register', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = validateUsername(body.username);
    if (!username) {
      res.status(400).json({
        error:
          'Username or email must be 3–80 characters using letters, numbers, or . _ - + @ symbols.',
      });
      return;
    }

    const password = validatePassword(body.password);
    if (!password) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters long.',
      });
      return;
    }

    const displayName =
      typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 60) : '';

    const created = registerUser({ username, password, displayName });
    if ('error' in created) {
      res.status(created.status).json({ error: created.error });
      return;
    }

    const token = issueSessionToken(created.user.id);
    res.status(201).json({ user: created.user, token });
  });

  router.post('/login', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password || username.length > 80 || password.length > 128) {
      res.status(400).json({ error: 'Please enter both username/email and password.' });
      return;
    }

    const user = authenticateUser(username, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid username/email or password.' });
      return;
    }

    const token = issueSessionToken(user.id);
    res.json({ user, token });
  });

  router.post('/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const verified = verifySessionToken(token);
      if (verified) {
        revokeSessionToken(verified.jti, verified.exp);
      }
    }
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  return router;
}
