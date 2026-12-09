import { BadRequestException, ConflictException, ForbiddenException, GoneException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { LoginDto, OtpSendDto, OtpVerifyDto } from '@smart-table/shared';
import { DbService } from '../db/db.service';
import { AuthService, type TokenPair } from './auth.service';
import { CaptchaService } from './captcha.service';
import { OtpMailer, devExpose } from './otp-mailer.service';
import { generateOtp, keyedHash, loginKey, maskEmail, safeEqualHex } from './otp.util';

export const MAX_FAILURES = 3;
export const LOCK_MINUTES = 15;
const OTP_TTL_MINUTES = 5;
const CHALLENGE_TTL_MINUTES = 10;
const MAX_OTP_SENDS = 3;
const RESEND_COOLDOWN_SECONDS = 60;

interface Challenge {
  id: string; user_id: string; restaurant_id: string; attempt_key: string;
  otp_hash: string | null; otp_expires_at: Date | null; email: string | null;
}

@Injectable()
export class CounterAuthService {
  private readonly log = new Logger('CounterAuth');
  private dummyHash?: Promise<string>;

  constructor(private db: DbService, private auth: AuthService, private captcha: CaptchaService, private mailer: OtpMailer) {}

  // ───────────── step 1: username + password ─────────────
  async start(dto: LoginDto, ip: string | undefined) {
    const key = loginKey(dto.restaurantCode, dto.username);
    await this.assertNotLocked(key);

    const rows = await this.db.query<{ id: string; restaurant_id: string; password_hash: string; email: string | null }>(
      `select u.id, u.restaurant_id, u.password_hash, u.email
         from users u join restaurants r on r.id = u.restaurant_id
        where lower(r.code) = lower($1) and lower(u.username) = lower($2) and u.role = 'COUNTER'
          and u.is_active and r.status = 'ACTIVE'`,
      [dto.restaurantCode, dto.username],
    );
    const u = rows[0];
    let ok = false;
    if (u) ok = await argon2.verify(u.password_hash, dto.password).catch(() => false);
    else {
      // equalise timing for unknown accounts
      this.dummyHash ??= argon2.hash('dummy-password-for-timing');
      await argon2.verify(await this.dummyHash, dto.password).catch(() => false);
    }
    if (!ok) throw await this.failure(key);

    if (!u.email) {
      throw new ForbiddenException('Two-factor sign-in is not set up for this account. Ask the platform administrator to set the owner email.');
    }

    // Only one live login attempt per account.
    await this.db.query('delete from login_challenges where user_id = $1 and consumed_at is null', [u.id]);
    const ch = await this.db.query<{ id: string }>(
      `insert into login_challenges (restaurant_id, user_id, attempt_key, ip, expires_at)
       values ($1, $2, $3, $4, now() + make_interval(mins => $5)) returning id`,
      [u.restaurant_id, u.id, key, ip ?? null, CHALLENGE_TTL_MINUTES],
    );
    const cap = await this.captcha.create();
    return {
      step: 'otp' as const,
      challengeId: ch[0].id,
      maskedEmail: maskEmail(u.email),
      captcha: this.publicCaptcha(cap),
    };
  }

  // ───────────── step 2: captcha, then send the OTP ─────────────
  async sendOtp(dto: OtpSendDto) {
    const ch = await this.loadChallenge(dto.challengeId);
    await this.assertNotLocked(ch.attempt_key);

    if (!(await this.captcha.consume(dto.captchaId, dto.captchaAnswer))) {
      const fresh = await this.captcha.create();
      throw new BadRequestException({ message: 'Captcha is incorrect or expired', captcha: this.publicCaptcha(fresh) });
    }

    const otp = generateOtp();
    const claimed = await this.db.query(
      `update login_challenges
          set otp_hash = $2, otp_expires_at = now() + make_interval(mins => $3),
              otp_sent_count = otp_sent_count + 1, last_sent_at = now(), otp_failures = 0
        where id = $1 and consumed_at is null and expires_at > now()
          and otp_sent_count < $4
          and (last_sent_at is null or last_sent_at < now() - make_interval(secs => $5))
        returning id`,
      [ch.id, keyedHash('otp', ch.id, otp), OTP_TTL_MINUTES, MAX_OTP_SENDS, RESEND_COOLDOWN_SECONDS],
    );
    if (!claimed.length) {
      const cur = await this.db.query<{ otp_sent_count: number; wait: number | null }>(
        `select otp_sent_count, greatest(0, ceil(extract(epoch from (last_sent_at + make_interval(secs => $2) - now()))))::int as wait
           from login_challenges where id = $1`,
        [ch.id, RESEND_COOLDOWN_SECONDS],
      );
      if (cur[0] && cur[0].otp_sent_count >= MAX_OTP_SENDS) {
        throw new ConflictException('Too many codes requested. Start the sign-in again.');
      }
      throw new HttpException({ message: `Please wait ${cur[0]?.wait ?? RESEND_COOLDOWN_SECONDS}s before requesting another code`, retryAfterSeconds: cur[0]?.wait ?? RESEND_COOLDOWN_SECONDS }, 409);
    }

    try {
      await this.mailer.send(ch.email!, otp);
    } catch (e) {
      this.log.error(`OTP email failed: ${(e as Error).message}`);
      // give the attempt back so the user can retry immediately
      await this.db.query(
        `update login_challenges set otp_hash = null, otp_expires_at = null, otp_sent_count = otp_sent_count - 1, last_sent_at = null where id = $1`,
        [ch.id],
      );
      throw new HttpException('We could not send the code. Try again shortly.', 502);
    }

    const fresh = await this.captcha.create(); // used if the user needs to resend
    return {
      sent: true,
      maskedEmail: maskEmail(ch.email!),
      expiresInSeconds: OTP_TTL_MINUTES * 60,
      resendAfterSeconds: RESEND_COOLDOWN_SECONDS,
      captcha: this.publicCaptcha(fresh),
      ...(devExpose() ? { devOtp: otp } : {}),
    };
  }

  // ───────────── step 3: verify the OTP, then issue tokens ─────────────
  async verify(dto: OtpVerifyDto): Promise<TokenPair> {
    const ch = await this.loadChallenge(dto.challengeId);
    await this.assertNotLocked(ch.attempt_key);

    if (!ch.otp_hash || !ch.otp_expires_at || ch.otp_expires_at < new Date()) {
      throw new BadRequestException('The code has expired or was not requested. Request a new one.');
    }
    if (!safeEqualHex(ch.otp_hash, keyedHash('otp', ch.id, dto.otp))) {
      await this.db.query('update login_challenges set otp_failures = otp_failures + 1 where id = $1', [ch.id]);
      const err = await this.failure(ch.attempt_key); // wrong codes count toward the same 3-strikes lock
      if (err.getStatus() === 423) {
        await this.db.query('update login_challenges set consumed_at = now(), otp_hash = null where id = $1', [ch.id]);
      }
      throw err;
    }

    // Atomic single use: a replayed or double-submitted code cannot win twice.
    const used = await this.db.query(
      `update login_challenges set consumed_at = now(), otp_hash = null where id = $1 and consumed_at is null returning id`,
      [ch.id],
    );
    if (!used.length) throw new ConflictException('This sign-in was already completed');

    await this.db.query('delete from login_attempts where key = $1', [ch.attempt_key]);
    return this.auth.issue(ch.user_id, ch.restaurant_id, 'COUNTER', await this.fullName(ch.user_id));
  }

  // ───────────── lockout ─────────────
  private async assertNotLocked(key: string) {
    const r = await this.db.query<{ secs: number }>(
      `select ceil(extract(epoch from (locked_until - now())))::int as secs from login_attempts where key = $1 and locked_until > now()`,
      [key],
    );
    if (r.length) throw this.locked(r[0].secs);
  }

  /** Records one failure atomically (one statement, so concurrent guesses cannot slip past the counter). */
  private async failure(key: string): Promise<HttpException> {
    const fresh = `(a.locked_until <= now() or a.last_failure_at < now() - make_interval(mins => $2))`;
    const rows = await this.db.query<{ failures: number; secs: number | null }>(
      `insert into login_attempts as a (key, failures, last_failure_at) values ($1, 1, now())
       on conflict (key) do update set
         failures = case when ${fresh} then 1 else a.failures + 1 end,
         last_failure_at = now(),
         locked_until = case when (case when ${fresh} then 1 else a.failures + 1 end) >= $3
                             then now() + make_interval(mins => $2) else null end
       returning failures, ceil(extract(epoch from (locked_until - now())))::int as secs`,
      [key, LOCK_MINUTES, MAX_FAILURES],
    );
    const { failures, secs } = rows[0];
    if (secs && secs > 0) return this.locked(secs);
    return new UnauthorizedException({ message: 'Invalid credentials or code', attemptsRemaining: Math.max(0, MAX_FAILURES - failures) });
  }

  private locked(seconds: number) {
    const mins = Math.ceil(seconds / 60);
    return new HttpException(
      { message: `Too many failed attempts. This account is locked for ${mins} more minute${mins === 1 ? '' : 's'}.`, retryAfterSeconds: seconds },
      423,
    );
  }

  // ───────────── helpers ─────────────
  private async loadChallenge(id: string): Promise<Challenge> {
    const rows = await this.db.query<Challenge>(
      `select c.id, c.user_id, c.restaurant_id, c.attempt_key, c.otp_hash, c.otp_expires_at, u.email
         from login_challenges c join users u on u.id = c.user_id
        where c.id = $1 and c.consumed_at is null and c.expires_at > now() and u.is_active and u.role = 'COUNTER'`,
      [id],
    );
    if (!rows.length) throw new GoneException('This sign-in has expired. Start again.');
    return rows[0];
  }

  private async fullName(userId: string) {
    return (await this.db.query<{ full_name: string }>('select full_name from users where id = $1', [userId]))[0].full_name;
  }

  publicCaptcha(c: { id: string; svg: string; answer: string }) {
    return { id: c.id, svg: c.svg, ...(devExpose() ? { devAnswer: c.answer } : {}) };
  }
}
