import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import type { Role } from '@smart-table/shared';
import { DbService } from '../db/db.service';

const REFRESH_TTL_DAYS = 30;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: { id: string; role: Role; fullName: string; restaurantId: string };
}

@Injectable()
export class AuthService {
  // Used to keep timing similar when the account does not exist.
  private dummyHash?: Promise<string>;

  constructor(private db: DbService, private jwt: JwtService) {}

  async login(restaurantCode: string, username: string, password: string, allowed: Role[]): Promise<TokenPair> {
    const rows = await this.db.query<{
      id: string; restaurant_id: string; role: Role; full_name: string; password_hash: string;
    }>(
      `select u.id, u.restaurant_id, u.role, u.full_name, u.password_hash
         from users u join restaurants r on r.id = u.restaurant_id
        where lower(r.code) = lower($1) and lower(u.username) = lower($2)
          and u.is_active and r.status = 'ACTIVE'`,
      [restaurantCode, username],
    );
    const u = rows[0];
    if (!u) {
      this.dummyHash ??= argon2.hash('dummy-password-for-timing');
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      throw new UnauthorizedException('Invalid credentials');
    }
    const ok = await argon2.verify(u.password_hash, password).catch(() => false);
    // Wrong portal (e.g. a waiter on the counter endpoint) gets the same generic error.
    if (!ok || !allowed.includes(u.role)) throw new UnauthorizedException('Invalid credentials');
    return this.issue(u.id, u.restaurant_id, u.role, u.full_name);
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const hash = sha256(refreshToken);
    const rows = await this.db.query<{
      id: string; user_id: string; restaurant_id: string; expires_at: Date; revoked_at: Date | null;
    }>('select id, user_id, restaurant_id, expires_at, revoked_at from refresh_tokens where token_hash = $1', [hash]);
    const t = rows[0];
    if (!t) throw new UnauthorizedException();
    if (t.revoked_at) {
      // A rotated token was presented again: treat as theft and revoke every session of the user.
      await this.db.query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [t.user_id]);
      throw new UnauthorizedException();
    }
    if (t.expires_at < new Date()) throw new UnauthorizedException();

    const users = await this.db.query<{ role: Role; full_name: string }>(
      `select u.role, u.full_name from users u join restaurants r on r.id = u.restaurant_id
        where u.id = $1 and u.restaurant_id = $2 and u.is_active and r.status = 'ACTIVE'`,
      [t.user_id, t.restaurant_id],
    );
    if (!users.length) throw new UnauthorizedException();

    const revoked = await this.db.query(
      'update refresh_tokens set revoked_at = now() where id = $1 and revoked_at is null returning id',
      [t.id],
    );
    if (!revoked.length) throw new UnauthorizedException(); // lost a race with a concurrent refresh
    return this.issue(t.user_id, t.restaurant_id, users[0].role, users[0].full_name);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.db.query('update refresh_tokens set revoked_at = now() where token_hash = $1 and revoked_at is null', [
      sha256(refreshToken),
    ]);
  }

  async issue(userId: string, restaurantId: string, role: Role, fullName: string): Promise<TokenPair> {
    const accessToken = await this.jwt.signAsync({ sub: userId, rid: restaurantId, typ: 'staff' });
    const refreshToken = randomBytes(48).toString('base64url');
    await this.db.query(
      `insert into refresh_tokens (restaurant_id, user_id, token_hash, expires_at)
       values ($1, $2, $3, now() + ($4 || ' days')::interval)`,
      [restaurantId, userId, sha256(refreshToken), String(REFRESH_TTL_DAYS)],
    );
    return { accessToken, refreshToken, expiresIn: 900, user: { id: userId, role, fullName, restaurantId } };
  }
}
