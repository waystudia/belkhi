// Redirect once to the private environment file. Do not display keys in the terminal.
import {generateVAPIDKeys} from 'web-push';
import {randomBytes} from 'node:crypto';
if (process.stdout.isTTY) throw Error('Redirect to a new file under umask 077');
const keys = generateVAPIDKeys();
process.stdout.write('VAPID_PUBLIC_KEY=' + keys.publicKey + '\nVAPID_PRIVATE_KEY=' + keys.privateKey +
  '\nPUSH_STORAGE_KEY=' + randomBytes(32).toString('base64url') + '\n');
