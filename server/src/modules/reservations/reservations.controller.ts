import type { Request, Response } from 'express';
import { getAuthUser } from '../../middleware/auth.js';
import { getValidated } from '../../middleware/validate.js';
import type { IdParam } from '../../shared/schemas.js';
import type {
  CreateReservationInput,
  ListMyReservationsQuery,
  ListReservationsQuery,
} from './reservations.schemas.js';
import * as reservationsService from './reservations.service.js';

export async function createReservation(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const body = getValidated<CreateReservationInput>(req, 'body');
  const reservation = await reservationsService.createReservation(user, body);
  res.status(201).json({ data: reservation });
}

export async function listMyReservations(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const query = getValidated<ListMyReservationsQuery>(req, 'query');
  const result = await reservationsService.listMyReservations(user, query);
  res.status(200).json(result);
}

export async function listReservations(req: Request, res: Response): Promise<void> {
  const query = getValidated<ListReservationsQuery>(req, 'query');
  const result = await reservationsService.listReservations(query);
  res.status(200).json(result);
}

export async function cancelReservation(req: Request, res: Response): Promise<void> {
  const user = getAuthUser(req);
  const { id } = getValidated<IdParam>(req, 'params');
  await reservationsService.cancelReservation(user, id);
  res.status(204).send();
}
