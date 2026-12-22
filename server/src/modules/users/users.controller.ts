import type { Request, Response } from 'express';
import { getAuthUser } from '../../middleware/auth.js';
import { getValidated } from '../../middleware/validate.js';
import { getRefreshToken } from '../../shared/cookies.js';
import type { IdParam } from '../../shared/schemas.js';
import type {
  ChangePasswordInput,
  CreateUserInput,
  ListUsersQuery,
  UpdateMeInput,
  UpdateUserInput,
} from './users.schemas.js';
import * as usersService from './users.service.js';

export function getMe(req: Request, res: Response): void {
  res.status(200).json({ data: getAuthUser(req) });
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const body = getValidated<UpdateMeInput>(req, 'body');
  const updated = await usersService.updateCurrentUser(user.id, body);
  res.status(200).json({ data: updated });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const body = getValidated<ChangePasswordInput>(req, 'body');
  await usersService.changePassword(user, body, getRefreshToken(req));
  res.status(204).send();
}

export async function listUsers(req: Request, res: Response): Promise<void> {
  const query = getValidated<ListUsersQuery>(req, 'query');
  const result = await usersService.listUsers(query);
  res.status(200).json(result);
}

export async function createUser(req: Request, res: Response): Promise<void> {
  const body = getValidated<CreateUserInput>(req, 'body');
  const user = await usersService.createUser(body);
  res.status(201).json({ data: user });
}

export async function getUser(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const user = await usersService.getUserDetails(id);
  res.status(200).json({ data: user });
}

export async function updateUser(req: Request, res: Response): Promise<void> {
  const actor = getAuthUser(req);
  const { id } = getValidated<IdParam>(req, 'params');
  const body = getValidated<UpdateUserInput>(req, 'body');
  const updated = await usersService.updateUser(actor, id, body);
  res.status(200).json({ data: updated });
}
