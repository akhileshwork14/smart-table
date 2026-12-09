import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  LoginSchema, OtpSendSchema, OtpVerifySchema, RefreshSchema,
  type LoginDto, type OtpSendDto, type OtpVerifyDto, type RefreshDto,
} from '@smart-table/shared';
import { ZodPipe } from '../common/zod.pipe';
import { Public } from './decorators';
import { AuthService } from './auth.service';
import { CaptchaService } from './captcha.service';
import { CounterAuthService } from './counter-auth.service';

const loginLimit = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private counter: CounterAuthService, private captcha: CaptchaService) {}

  // Counter sign-in is three steps and tokens are issued only by the last one:
  //   1. /counter/login       username + password  -> challengeId + captcha (no tokens)
  //   2. /counter/otp/send    captcha answer       -> a 6-digit code is emailed
  //   3. /counter/otp/verify  the code             -> access + refresh tokens
  // Three wrong passwords or codes lock the account for 15 minutes (HTTP 423).
  @Public() @Throttle(loginLimit) @Post('counter/login') @HttpCode(200)
  counterLogin(@Body(new ZodPipe(LoginSchema)) b: LoginDto, @Req() req: { ip?: string }) {
    return this.counter.start(b, req.ip);
  }

  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('counter/otp/send') @HttpCode(200)
  counterOtpSend(@Body(new ZodPipe(OtpSendSchema)) b: OtpSendDto) {
    return this.counter.sendOtp(b);
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('counter/otp/verify') @HttpCode(200)
  counterOtpVerify(@Body(new ZodPipe(OtpVerifySchema)) b: OtpVerifyDto) {
    return this.counter.verify(b);
  }

  /** A fresh captcha image (for example after a wrong answer or a long pause). */
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('captcha') @HttpCode(200)
  async newCaptcha() {
    return this.counter.publicCaptcha(await this.captcha.create());
  }

  // Managers and waiters share the mobile app; kitchen has its own screen.
  @Public() @Throttle(loginLimit) @Post('staff/login') @HttpCode(200)
  staff(@Body(new ZodPipe(LoginSchema)) b: LoginDto) {
    return this.auth.login(b.restaurantCode, b.username, b.password, ['MANAGER', 'WAITER']);
  }

  @Public() @Throttle(loginLimit) @Post('kitchen/login') @HttpCode(200)
  kitchen(@Body(new ZodPipe(LoginSchema)) b: LoginDto) {
    return this.auth.login(b.restaurantCode, b.username, b.password, ['KITCHEN']);
  }

  @Public() @Throttle(loginLimit) @Post('refresh') @HttpCode(200)
  refresh(@Body(new ZodPipe(RefreshSchema)) b: RefreshDto) {
    return this.auth.refresh(b.refreshToken);
  }

  @Public() @Post('logout') @HttpCode(204)
  async logout(@Body(new ZodPipe(RefreshSchema)) b: RefreshDto) {
    await this.auth.logout(b.refreshToken);
  }
}
