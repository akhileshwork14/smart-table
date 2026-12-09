import { randomInt } from 'node:crypto';

// No look-alikes (0/O, 1/I/L) so honest users are not punished by the distortion.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const W = 190;
const H = 64;

export const captchaText = (len = 5): string =>
  Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const r = (min: number, max: number) => randomInt(min, max + 1);

/**
 * Self-contained SVG captcha: rotated and shifted glyphs, a wavy strike-through, noise lines and dots.
 * Text comes only from ALPHABET, so nothing in the output needs escaping.
 * It stops casual scripts, not a determined attacker with an OCR service; the account lock (3 tries / 15 min)
 * and the OTP are the real protection. The provider can be swapped later without touching the login flow.
 */
export function renderCaptcha(text: string): string {
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`];
  parts.push(`<rect width="${W}" height="${H}" fill="hsl(${r(190, 230)},40%,94%)"/>`);
  for (let i = 0; i < 7; i++) {
    parts.push(`<line x1="${r(0, W)}" y1="${r(0, H)}" x2="${r(0, W)}" y2="${r(0, H)}" stroke="hsl(${r(0, 360)},45%,60%)" stroke-width="${r(1, 2)}" opacity="0.7"/>`);
  }
  const step = (W - 30) / text.length;
  [...text].forEach((ch, i) => {
    const x = 18 + i * step + r(-3, 3);
    const y = 40 + r(-6, 6);
    parts.push(
      `<text x="${x}" y="${y}" font-family="Verdana, Arial, sans-serif" font-size="${r(30, 38)}" font-weight="700" ` +
        `fill="hsl(${r(0, 360)},55%,32%)" transform="rotate(${r(-28, 28)} ${x} ${y})">${ch}</text>`,
    );
  });
  const y0 = r(22, 42);
  parts.push(
    `<path d="M0 ${y0} C ${W * 0.25} ${y0 + r(-22, 22)}, ${W * 0.5} ${y0 + r(-22, 22)}, ${W * 0.75} ${y0 + r(-18, 18)} S ${W} ${y0 + r(-12, 12)}, ${W} ${y0}" ` +
      `fill="none" stroke="hsl(${r(0, 360)},50%,35%)" stroke-width="2"/>`,
  );
  for (let i = 0; i < 40; i++) {
    parts.push(`<circle cx="${r(0, W)}" cy="${r(0, H)}" r="${r(1, 2)}" fill="hsl(${r(0, 360)},40%,45%)" opacity="0.6"/>`);
  }
  parts.push('</svg>');
  return parts.join('');
}
