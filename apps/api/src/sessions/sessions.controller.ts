import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { UuidParamSchema } from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, Roles, type AuthUser } from '../auth/decorators';
import { SessionsService } from './sessions.service';

@Controller('sessions')
export class SessionsController {
  constructor(private svc: SessionsService) {}

  @Roles('COUNTER', 'MANAGER') @Post(':id/close') @HttpCode(200)
  close(@CurrentUser() u: AuthUser, @Param('id', new ZodPipe(UuidParamSchema.shape.id)) id: string) {
    return this.svc.close(u, id);
  }
}
