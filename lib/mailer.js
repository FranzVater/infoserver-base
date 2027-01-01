import nodemailer from 'nodemailer';
import { config } from './config.js';
import { readMailConfig } from './mailConfig.js';

// Einstellungen bei jedem Versand neu lesen: Änderungen (Seite portal.admin.mail,
// setup_server.sh) wirken ohne Neustart.
function transport(ms) {
   const port = parseInt(ms.ports || '587');
   return nodemailer.createTransport({
      host:   ms.servers || 'localhost',
      port,
      secure: port === 465,   // 465: TLS von Anfang an, sonst STARTTLS
      auth:   (ms.username && ms.password) ? { user: ms.username, pass: ms.password } : undefined,
      tls:    { rejectUnauthorized: false },
      connectionTimeout: 20000,
      greetingTimeout:   20000,
   });
}

// attachments: nodemailer-Format, z.B. [{ filename, content }] oder [{ filename, path }]
export async function sendMail({ from, to, subject, text, attachments }) {
   const ms = readMailConfig(config.serverIni);
   const fromAddr = from ?? (ms.from || 'portal@localhost');
   const toAddr   = to || ms.from;
   await transport(ms).sendMail({ from: fromAddr, to: toAddr, subject, text, attachments });
}
