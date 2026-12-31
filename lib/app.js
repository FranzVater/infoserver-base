// Fastify instance of the infoserver (infoserver-node/server.js imports it, the
// route files in ../routes/ register their routes on it)
import Fastify from 'fastify';
import formbody from '@fastify/formbody';
import multipart from '@fastify/multipart';
import { fastifyLogger } from './log.js';

export const app = Fastify({ loggerInstance: fastifyLogger });
await app.register(formbody);
await app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });
// WOPI-Binärdaten (PutFile: application/octet-stream, PUT_RELATIVE: image/* etc.)
// Spezifische Parser von formbody/multipart bleiben vorrangig; '*' greift nur für unbekannte Typen.
app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 200 * 1024 * 1024 }, (_req, body, done) => done(null, body));
app.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 200 * 1024 * 1024 }, (_req, body, done) => done(null, body));
