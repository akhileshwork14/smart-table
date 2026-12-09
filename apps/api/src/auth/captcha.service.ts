import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';
import { captchaText, renderCaptcha } from './captcha.render';
import { keyedHash, normalizeCaptcha, safeEqualHex } from './otp.util';

const CAPTCHA_TTL_SECONDS = 180;

@Injectable()
export class CaptchaService {
  constructor(private db: DbService) {}

  async create(): Promise<{ id: string; svg: string; answer: string }> {
    const answer = captchaText();
    const rows = await this.db.query<{ id: string }>(
      `insert into captchas (answer_hash, expires_at) values ('pending', now() + make_interval(secs => $1)) returning id`,
      [CAPTCHA_TTL_SECONDS],
    );
    const id = rows[0].id;
    await this.db.query('update captchas set answer_hash = $2 where id = $1', [id, keyedHash('captcha', id, answer)]);
    if (Math.random() < 0.05) {
      // opportunistic housekeeping; the tables stay tiny without a scheduler
      await this.db.query(`delete from captchas where expires_at < now() - interval '1 hour'`);
      await this.db.query(`delete from login_challenges where created_at < now() - interval '1 day'`);
    }
    return { id, svg: renderCaptcha(answer), answer };
  }

  /** Single use: the captcha is burned on the first attempt, right or wrong, so it cannot be guessed repeatedly. */
  async consume(id: string, answer: string): Promise<boolean> {
    const rows = await this.db.query<{ answer_hash: string }>(
      `update captchas set used_at = now() where id = $1 and used_at is null and expires_at > now() returning answer_hash`,
      [id],
    );
    if (!rows.length) return false;
    return safeEqualHex(rows[0].answer_hash, keyedHash('captcha', id, normalizeCaptcha(answer)));
  }
}
