import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  AssignmentHistoryQuerySchema, ManualAssignSchema,
  type AssignmentHistoryQuery, type ManualAssignDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { AssignmentsService } from './assignments.service';

// Waiters and Kitchen get 403 on every route here: they can neither see nor change assignments.
@Controller('assignments')
export class AssignmentsController {
  constructor(private svc: AssignmentsService) {}

  /** Assign an unassigned table, or reassign an assigned one. Always recorded as MANUAL. */
  @Roles('COUNTER', 'MANAGER') @Post('manual') @HttpCode(200)
  manual(@CurrentUser() u: AuthUser, @Body(new ZodPipe(ManualAssignSchema)) b: ManualAssignDto) {
    return this.svc.manual(u, b.sessionId, b.waiterId, b.reason);
  }

  @Roles('COUNTER', 'MANAGER') @Get('workload')
  workload(@CurrentUser() u: AuthUser) {
    return this.svc.workload(u.restaurantId);
  }

  @Roles('COUNTER', 'MANAGER') @Get('unassigned')
  unassigned(@CurrentUser() u: AuthUser) {
    return this.svc.unassigned(u.restaurantId);
  }

  @Roles('COUNTER', 'MANAGER') @Get('history')
  history(@CurrentUser() u: AuthUser, @Query(new ZodPipe(AssignmentHistoryQuerySchema)) q: AssignmentHistoryQuery) {
    return this.svc.history(u.restaurantId, q.sessionId, q.limit);
  }
}
