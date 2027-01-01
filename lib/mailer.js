import nodemailer from 'nodemailer';
import { readFileSync } from 'fs';
import { config } from './config.js';

function readIni(file) {
   const cfg = {};
   let section = '';
   for (const line of readFileSync(file, 'utf8').split('\n')) {
      const s = line.trim();
      const secMatch = s.match(/^\[(.+)\]$/);
      if (secMatch) { section = secMatch[1]; cfg[section] ??= {}; continue; }
      const kvMatch = s.match(/^([^=]+)=(.*)$/);
      if (kvMatch) cfg[section][kvMatch[1].trim()] = kvMatch[2].trim();
   }
   return cfg;
}

const ini = readIni(config.serverIni);
const ms  = ini['MailServer'] ?? {};

const transporter = nodemailer.createTransport({
   host:   ms.servers  ?? 'localhost',
   port:   parseInt(ms.ports ?? '587'),
   secure: parseInt(ms.ports ?? '587') === 465,   // 465: TLS von Anfang an, sonst STARTTLS
   auth:   (ms.username && ms.password) ? { user: ms.username, pass: ms.password } : undefined,
   tls:    { rejectUnauthorized: false },
});

// attachments: nodemailer-Format, z.B. [{ filename, content }] oder [{ filename, path }]
export async function sendMail({ from, to, subject, text, attachments }) {
   const fromAddr = from ?? ms.from ?? 'portal@localhost';
   const toAddr   = to || ms.from;
   await transporter.sendMail({ from: fromAddr, to: toAddr, subject, text, attachments });
}
