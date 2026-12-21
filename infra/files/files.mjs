import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxBytes = 5242880;
const digest = data => createHash('sha256').update(data).digest('hex');
export const failure = status => Object.assign(new Error('File request failed'), {status});

function decode({data, mime}) {
  if (typeof data !== 'string' || data.length > 6990508) throw failure(413);
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > maxBytes || bytes.toString('base64') !== data) throw failure(400);
  const header = bytes.subarray(0, 12).toString('hex');
  if (!(mime === 'image/png' && header.startsWith('89504e470d0a1a0a') ||
        mime === 'image/jpeg' && header.startsWith('ffd8ff') ||
        mime === 'image/webp' && /^52494646.{8}57454250/.test(header) ||
        mime === 'application/pdf' && header.startsWith('255044462d'))) throw failure(400);
  return bytes;
}

// S3 gets no filenames, account IDs, or readable payloads. The AAD binds each
// encrypted blob to its server-generated object ID, preventing substitution.
export function encryptedBlobs(storage, key) {
  if (key.length !== 32) throw Error('Invalid FILES_ENCRYPTION_KEY');
  return {
    async write(row, bytes) {
      if (digest(bytes) !== row.digest || !uuid.test(row.id)) throw failure(409);
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(row.id));
      const ciphertext = Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
      await storage.put('v1/' + row.id, ciphertext);
    },
    async read(row) {
      if (!uuid.test(row.id)) throw failure(404);
      const blob = Buffer.from(await storage.get('v1/' + row.id));
      const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
      cipher.setAAD(Buffer.from(row.id));
      cipher.setAuthTag(blob.subarray(-16));
      const bytes = Buffer.concat([cipher.update(blob.subarray(12, -16)), cipher.final()]);
      if (digest(bytes) !== row.digest) throw failure(502);
      return bytes.toString('base64');
    }
  };
}

export function files({rpc, worker, blobs}) {
  return {
    async mirrorOne() {
      const job = await worker('next');
      if (!job) return false;
      await blobs.write(job, Buffer.from(job.data, 'base64'));
      if (!await worker('done', {id:job.id, digest:job.digest})) throw failure(502);
      return true;
    },
    async document(token, {project_id, file_id}) {
      if (typeof project_id !== 'string' || !uuid.test(project_id.replace(/^agreement-/, '')) ||
          typeof file_id !== 'string' || !uuid.test(file_id)) throw failure(400);
      // The JWT is checked as the caller, never as the service account.
      const row = await rpc('belkhi_attachment', {project_id, file_id}, token);
      if (row) {
        try {
          return {name:row.name, mime:row.mime, data:await blobs.read(row)};
        } catch {
          console.warn('S3 read failed, checking original through the ledger');
        }
      }
      return rpc('belkhi_deal_files', {project_id,action:'file',payload:{id:file_id}}, token);
    },
    async personal(token, body) {
      const {id, action, actorId, ids} = body;
      const actor = await rpc('belkhi_file_actor', {}, token);
      if (!uuid.test(actor) || actor !== actorId) throw failure(403);
      const valid = value => typeof value === 'string' && uuid.test(value);
      if (action === 'exists') {
        if (!Array.isArray(ids) || ids.length > 500 || !ids.every(valid)) throw failure(400);
        return worker('exists', {actor,ids});
      }
      if (!valid(id)) throw failure(400);
      if (action === 'read') {
        const row = await worker('read', {actor,id});
        if (!row) throw failure(404);
        return {mime:row.mime, data:await blobs.read(row)};
      }
      if (action !== 'save') throw failure(400);
      const bytes = decode(body);
      const sha = digest(bytes);
      const row = await worker('reserve', {actor,id,mime:body.mime,digest:sha});
      if (row.digest !== sha || row.mime !== body.mime) throw failure(409);
      if (row.ready) return {id,existing:true};
      await blobs.write(row, bytes);
      if (!await worker('publish', {actor,id,digest:sha})) throw failure(502);
      return {id};
    }
  };
}
