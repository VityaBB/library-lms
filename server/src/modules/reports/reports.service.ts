import { pool } from '../../db/pool.js';
import type { ReportSummaryDto } from '../../shared/dto.js';
import * as reservationsRepository from '../reservations/reservations.repository.js';
import * as reportsRepository from './reports.repository.js';

export async function getSummary(): Promise<ReportSummaryDto> {
  await reservationsRepository.expireOverdueReservations(pool);
  return reportsRepository.getReportSummary(pool);
}
