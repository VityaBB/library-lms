import type { PublicUser } from '../shared/user.js';

declare global {
  namespace Express {
    interface Request {
      id: string;
      user?: PublicUser;
      validated?: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
