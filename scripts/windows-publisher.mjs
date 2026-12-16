import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export function shouldSignNative(source, output, env = process.env) {
  if (env.ARKVORY_SIGN_NATIVE !== '1') return false;
  if (
    !env.ARKVORY_RELEASE_ARTIFACT ||
    !env.ARKVORY_NATIVE_ARTIFACT ||
    resolve(env.ARKVORY_RELEASE_ARTIFACT) !== resolve(source) ||
    resolve(env.ARKVORY_NATIVE_ARTIFACT) !== resolve(output)
  )
    throw new Error('Signing requires the explicitly selected release candidate and output');
  return true;
}

/** Never expose the private key or inherit PowerShell 7's incompatible module search path. */
export function publisher(action, directory) {
  if (process.platform !== 'win32')
    throw Error('A Windows release workstation is required to verify Authenticode');
  if (!['verify', 'sign', 'preflight'].includes(action)) throw Error('Unknown publisher action');
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'RemoteSigned',
      '-File',
      fileURLToPath(new URL('./windows-publisher.ps1', import.meta.url)),
      ...(action === 'preflight' ? ['-Preflight'] : ['-Directory', directory]),
      ...(action === 'sign' ? ['-Sign'] : []),
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      timeout: 180_000,
      env: Object.fromEntries(
        Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'psmodulepath'),
      ),
    },
  );
}
