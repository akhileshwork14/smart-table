import { Body, CanActivate, Controller, ExecutionContext, HttpCode, Param, Patch, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { CounterEmailSchema, OnboardRestaurantSchema, type CounterEmailDto, type OnboardRestaurantDto } from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { Public } from '../auth/decorators';
import { RestaurantsService } from './restaurants.service';

function keyMatches(given: string | undefined): boolean {
  const expected = Buffer.from(process.env.PLATFORM_ADMIN_KEY ?? '');
  const actual = Buffer.from(given ?? '');
  return expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Runs before body validation so a missing platform key is 401, not a validation 400. */
class PlatformKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>();
    if (!keyMatches(req.headers['x-platform-key'])) throw new UnauthorizedException();
    return true;
  }
}

@Controller('platform/restaurants')
export class RestaurantsController {
  constructor(private svc: RestaurantsService) {}

  /** Platform-operator only (not a restaurant role): onboards a new independent restaurant. */
  @Public() @UseGuards(PlatformKeyGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post() @HttpCode(201)
  onboard(@Body(new ZodPipe(OnboardRestaurantSchema)) body: OnboardRestaurantDto) {
    return this.svc.onboard(body);
  }

  /** For owners created before two-factor sign-in existed, or to change the owner's email. */
  @Public() @UseGuards(PlatformKeyGuard) @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Patch(':code/counter-email') @HttpCode(200)
  counterEmail(@Param('code') code: string, @Body(new ZodPipe(CounterEmailSchema)) body: CounterEmailDto) {
    return this.svc.setCounterEmail(code, body.email);
  }
}
